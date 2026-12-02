const express = require("express");
const http = require("http");
const WebSocket = require("ws");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static("public"));
app.get("/", (req, res) => {
  res.sendFile(__dirname + "/public/index.html");
});

wss.on("connection", (ws) => {
  console.log("SECURITY: Device Connected");

  ws.send(JSON.stringify({
    type: "welcome",
    message: "Welcome to Security"
  }));

  ws.on("message", (message) => {
    console.log("Received:", message.toString());

    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message.toString());
      }
    });
  });
});

server.listen(3000, "0.0.0.0", () => {
  console.log("SECURITY SERVER RUNNING");
  console.log("http://localhost:3000");
});