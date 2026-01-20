import WebSocket from "ws"
import express from "express"
import cors from "cors"
import { v4 as uuidv4 } from "uuid"

const app = express()
app.use(
  cors({
    origin: "http://localhost:3000",
    credentials: true,
  }),
)
app.use(express.json())

interface ClientConnection {
  ws: WebSocket
  userId: string
  roomId: string
  username?: string
}

const wss = new WebSocket.Server({ port: 8080 })
const connections: Map<WebSocket, ClientConnection> = new Map()
const rooms: Map<string, Set<WebSocket>> = new Map()

wss.on("connection", (ws) => {
  const userId = uuidv4()
  console.log(`New client connected with ID: ${userId}`)

  ws.on("message", (message) => {
    try {
      const parsedMessage = JSON.parse(message.toString())
      console.log("Received message:", parsedMessage)

      if (parsedMessage.type === "join-room") {
        // Handle room joining
        const { roomId, username } = parsedMessage

        // Remove from previous room if exists
        const existingConnection = connections.get(ws)
        if (existingConnection) {
          const oldRoom = rooms.get(existingConnection.roomId)
          if (oldRoom) {
            oldRoom.delete(ws)
            if (oldRoom.size === 0) {
              rooms.delete(existingConnection.roomId)
            }
          }
        }

        // Add to new room
        const clientConnection: ClientConnection = {
          ws,
          userId,
          roomId,
          username,
        }
        connections.set(ws, clientConnection)

        if (!rooms.has(roomId)) {
          rooms.set(roomId, new Set())
        }
        rooms.get(roomId)!.add(ws)

        // Send confirmation to client
        ws.send(
          JSON.stringify({
            type: "room-joined",
            userId,
            roomId,
            username,
            connectedUsers: Array.from(rooms.get(roomId)!).map((clientWs) => {
              const conn = connections.get(clientWs)
              return {
                userId: conn?.userId,
                username: conn?.username,
              }
            }),
          }),
        )

        // Notify other users in the room
        const roomConnections = rooms.get(roomId)!
        roomConnections.forEach((clientWs) => {
          if (clientWs !== ws && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: "user-joined",
                userId,
                username,
                roomId,
              }),
            )
          }
        })

        console.log(`User ${username} (${userId}) joined room ${roomId}. Room size: ${roomConnections.size}`)
      } else if (parsedMessage.type === "chat-message") {
        // Handle chat messages
        const connection = connections.get(ws)
        if (!connection) return

        const messageWithSender = {
          ...parsedMessage,
          senderId: connection.userId,
          senderUsername: connection.username,
          roomId: connection.roomId,
          type: "chat-message",
          timestamp: new Date().toISOString(),
        }

        // Broadcast to all other users in the same room
        const roomConnections = rooms.get(connection.roomId)
        if (roomConnections) {
          roomConnections.forEach((clientWs) => {
            if (clientWs !== ws && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify(messageWithSender))
            }
          })
        }
      }
    } catch (error) {
      console.error("Error parsing message:", error)
    }
  })

  ws.on("close", () => {
    const connection = connections.get(ws)
    if (connection) {
      const room = rooms.get(connection.roomId)
      if (room) {
        room.delete(ws)

        // Notify other users in the room
        room.forEach((clientWs) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: "user-left",
                userId: connection.userId,
                username: connection.username,
                roomId: connection.roomId,
              }),
            )
          }
        })

        // Remove empty room
        if (room.size === 0) {
          rooms.delete(connection.roomId)
        }
      }
      connections.delete(ws)
      console.log(`User ${connection.username} (${connection.userId}) disconnected from room ${connection.roomId}`)
    }
  })

  ws.on("error", (error) => {
    console.error("WebSocket error:", error)
  })
})

console.log("WebSocket server running on port 8080")
console.log("Rooms will be created dynamically when users join")
