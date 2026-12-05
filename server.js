const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const mqtt = require("mqtt");
 
const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
 
app.use(express.json());
 
let lastMotion = null;
let lastAlarm = false;
let lastEnvironment = null;
let eventHistory = [];
 
const MQTT_HOST =
  process.env.MQTT_HOST ||
  "j0491b0b.ala.us-east-1.emqxsl.com";
 
const MQTT_USERNAME = process.env.MQTT_USERNAME;
const MQTT_PASSWORD = process.env.MQTT_PASSWORD;
 
let mqttClient = null;
 
function addEvent(type, message) {
  eventHistory.unshift({
    type,
    message,
    time: new Date().toLocaleString()
  });
 
  if (eventHistory.length > 100) {
    eventHistory.pop();
  }
}
 
function broadcast(data) {
  const message = JSON.stringify(data);
 
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}
 
function updateMotion(motion) {
  if (motion !== lastMotion) {
    lastMotion = motion;
    addEvent(
      "motion",
      motion ? "Motion Detected" : "Motion Cleared"
    );
  }
 
  broadcast({
    type: "motion",
    active: motion
  });
}
 
// ---------------- MQTT CONNECTION ----------------
if (MQTT_USERNAME && MQTT_PASSWORD) {
  mqttClient = mqtt.connect(
    `mqtts://${MQTT_HOST}:8883`,
    {
      username: MQTT_USERNAME,
      password: MQTT_PASSWORD,
      reconnectPeriod: 5000,
      connectTimeout: 10000
    }
  );
 
  mqttClient.on("connect", () => {
    console.log("SECURITY MQTT CONNECTED");
 
    mqttClient.subscribe(
      [
        "security/motion",
        "security/alarm/state",
        "security/environment"
      ],
      (err) => {
        if (err) {
          console.log("MQTT Subscribe Error:", err.message);
        } else {
          console.log("MQTT SUBSCRIBED");
        }
      }
    );
  });
 
  mqttClient.on("message", (topic, message) => {
    try {
      const data = JSON.parse(message.toString());
 
      if (
        topic === "security/motion" &&
        typeof data.active === "boolean"
      ) {
        updateMotion(data.active);
        console.log("MQTT Motion:", data.active);
      }
 
      if (
        topic === "security/alarm/state" &&
        typeof data.active === "boolean"
      ) {
        if (data.active !== lastAlarm) {
          lastAlarm = data.active;
          addEvent(
            "alarm",
            lastAlarm
              ? "Manual Alarm Activated"
              : "Manual Alarm Deactivated"
          );
        }
 
        broadcast({
          type: "alarm",
          active: lastAlarm
        });
      }
 
      if (topic === "security/environment") {
        const temperature = Number(data.temperature);
        const humidity = Number(data.humidity);
 
        if (
          Number.isFinite(temperature) &&
          Number.isFinite(humidity) &&
          typeof data.fan === "boolean"
        ) {
          const changed =
            !lastEnvironment ||
            lastEnvironment.temperature !== temperature ||
            lastEnvironment.humidity !== humidity ||
            lastEnvironment.fan !== data.fan;
 
          lastEnvironment = {
            temperature,
            humidity,
            fan: data.fan,
            updatedAt: new Date().toISOString()
          };
 
          broadcast({
            type: "environment",
            ...lastEnvironment
          });
 
          if (changed) {
            addEvent(
              "environment",
              `Temperature ${temperature.toFixed(1)} C, Humidity ${humidity.toFixed(1)}%, Fan ${data.fan ? "ON" : "OFF"}`
            );
          }
 
          console.log("MQTT Environment:", lastEnvironment);
        } else {
          console.log("Invalid environment payload:", data);
        }
      }
    } catch (error) {
      console.log("MQTT Message Error:", error.message);
    }
  });
 
  mqttClient.on("error", (error) => {
    console.log("MQTT Error:", error.message);
  });
 
  mqttClient.on("reconnect", () => {
    console.log("MQTT RECONNECTING");
  });
} else {
  console.log("MQTT credentials are not configured");
}
 
// ---------------- API ROUTES ----------------
app.get("/api/alarm", (req, res) => {
  res.json({ active: lastAlarm });
});
 
app.get("/api/environment", (req, res) => {
  res.json(lastEnvironment);
});
 
app.get("/api/history", (req, res) => {
  res.json(eventHistory);
});
 
app.use(express.static(__dirname));
 
app.get("/", (req, res) => {
  res.sendFile(__dirname + "/index.html");
});
 
// Legacy HTTP motion endpoint
app.post("/api/motion", (req, res) => {
  const motion = req.body.motion;
 
  if (typeof motion !== "boolean") {
    return res.status(400).json({
      success: false,
      message: "Invalid motion value"
    });
  }
 
  updateMotion(motion);
  console.log("HTTP Motion:", motion);
  res.json({ success: true });
});
 
// ---------------- WEBSOCKET ----------------
wss.on("connection", (ws) => {
  console.log("Dashboard Connected");
 
  if (lastMotion !== null) {
    ws.send(JSON.stringify({
      type: "motion",
      active: lastMotion
    }));
  }
 
  ws.send(JSON.stringify({
    type: "alarm",
    active: lastAlarm
  }));
 
  if (lastEnvironment !== null) {
    ws.send(JSON.stringify({
      type: "environment",
      ...lastEnvironment
    }));
  }
 
  ws.send(JSON.stringify({
    type: "welcome",
    message: "Welcome to SECURITY"
  }));
 
  ws.on("message", (message) => {
    console.log("Received:", message.toString());
 
    try {
      const data = JSON.parse(message.toString());
 
      if (
        data.type === "alarm" &&
        typeof data.active === "boolean"
      ) {
        if (data.active !== lastAlarm) {
          lastAlarm = data.active;
 
          addEvent(
            "alarm",
            lastAlarm
              ? "Manual Alarm Activated"
              : "Manual Alarm Deactivated"
          );
        }
 
        if (mqttClient && mqttClient.connected) {
          mqttClient.publish(
            "security/alarm/set",
            JSON.stringify({ active: lastAlarm }),
            { retain: true },
            (error) => {
              if (error) {
                console.log("MQTT Alarm Publish Error:", error.message);
              } else {
                console.log(
                  "MQTT Alarm Publish:",
                  lastAlarm ? "ON" : "OFF"
                );
              }
            }
          );
        }
 
        broadcast({
          type: "alarm",
          active: lastAlarm
        });
 
        console.log("Alarm:", lastAlarm);
      }
    } catch (error) {
      console.log("Message Error:", error.message);
    }
  });
 
  ws.on("close", () => {
    console.log("Dashboard Disconnected");
  });
 
  ws.on("error", (error) => {
    console.log("WebSocket Error:", error.message);
  });
});
 
// ---------------- START SERVER ----------------
server.listen(
  process.env.PORT || 3000,
  "0.0.0.0",
  () => {
    console.log("SECURITY SERVER RUNNING");
  }
);

