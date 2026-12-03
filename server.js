const express = require("express");
const http = require("http");
const WebSocket = require("ws");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

let lastMotion = null;
let lastAlarm = false;
let eventHistory = [];
function addEvent(type, message) {
  eventHistory.unshift({
    type: type,
    message: message,
    time: new Date().toLocaleString()
  });

  if (eventHistory.length > 100) {
    eventHistory.pop();
  }
}
app.use(express.json());

app.get("/api/alarm", (req, res) => {
  res.json({ active: lastAlarm });
});
app.get("/api/history", (req, res) => {
  res.json(eventHistory);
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
  addEvent(
  "motion",
  motion ? "Motion Detected" : "Motion Cleared"
);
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
 
      if (data.active !== lastAlarm) {
        lastAlarm = data.active;

        addEvent(
         "alarm",
        data.active
         ? "Manual Alarm Activated"
         : "Manual Alarm Deactivated"
     );
    }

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
