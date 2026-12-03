const express = require("express");
const http = require("http");
const WebSocket = require("ws");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

let lastMotion = null;
let lastAlarm = false;

app.use(express.json());

app.get("/api/alarm", (req, res) => {
  res.json({ active: lastAlarm });
});

app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(__dirname + "/index.html");
});

// Receive motion data from ESP32
app.post("/api/motion", (req, res) => {
  const motion = req.body.motion;

  if (typeof motion !== "boolean") {
    return res.status(400).json({
      success: false,
      message: "Invalid motion value"
    });
  }

  lastMotion = motion;

  const message = JSON.stringify({
    type: "motion",
    active: motion
  });

  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });

  console.log("Motion:", motion);

  res.json({ success: true });
});

// WebSocket connection
wss.on("connection", (ws) => {
  console.log("Dashboard Connected");

  if (lastMotion !== null) {
    ws.send(JSON.stringify({
      type: "motion",
      active: lastMotion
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

      if (data.type === "alarm" &&
          typeof data.active === "boolean") {
        lastAlarm = data.active;
        console.log("Alarm:", lastAlarm);
      }
    } catch (error) {
      console.log("Message Error:", error.message);
    }

    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message.toString());
      }
    });
  });

  ws.on("close", () => {
    console.log("Dashboard Disconnected");
  });

  ws.on("error", (error) => {
    console.log("WebSocket Error:", error.message);
  });
});

// Start server
server.listen(process.env.PORT || 3000, "0.0.0.0", () => {
  console.log("SECURITY SERVER RUNNING");
});
// Start server
server.listen(process.env.PORT || 3000, "0.0.0.0", () => {
  console.log("SECURITY SERVER RUNNING");
});
