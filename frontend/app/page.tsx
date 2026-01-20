"use client"

import type React from "react"
import { useRef, useEffect, useState, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarProvider,
  SidebarTrigger,
  SidebarInset,
} from "@/components/ui/sidebar"
import { Users, Hash } from "lucide-react"
import { v4 as uuidv4 } from "uuid"

interface Message {
  id: number
  content: string
  role: "user" | "system"
  senderId?: string
  senderUsername?: string
  timestamp?: string
}

interface ConnectedUser {
  userId: string
  username: string
}

function ChatSidebar({
  currentRoomId,
  currentUsername,
  connectedUsers,
  currentUserId,
  onLeaveRoom,
}: {
  currentRoomId: string
  currentUsername: string
  connectedUsers: ConnectedUser[]
  currentUserId: string
  onLeaveRoom: () => void
}) {
  return (
    <Sidebar>
      <SidebarHeader className="p-4">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Hash className="h-4 w-4 text-sidebar-foreground" />
            <h3 className="font-semibold text-sidebar-foreground truncate">{currentRoomId}</h3>
          </div>
            <p className="bg-sidebar-accent hover:bg-amber-300 text-sidebar-foreground/70 p-2 rounded-md cursor-pointer" onClick={() => {
              navigator.clipboard.writeText(currentRoomId)
            }}>copy room-id</p>
          <p className="text-sm text-sidebar-foreground/70">You: {currentUsername}</p>
          <Button
            onClick={onLeaveRoom}
            variant="outline"
            size="sm"
            className="w-full bg-transparent border-sidebar-border text-sidebar-foreground hover:bg-sidebar-accent"
          >
            Leave Room
          </Button>
        </div>
      </SidebarHeader>

      <SidebarContent className="p-4">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-sidebar-foreground" />
            <h4 className="font-medium text-sidebar-foreground">Connected ({connectedUsers.length})</h4>
          </div>
          <div className="space-y-2">
            {connectedUsers.map((user) => (
              <div key={user.userId} className="text-sm p-2 bg-sidebar-accent rounded-md text-sidebar-foreground">
                {user.username}
                {user.userId === currentUserId && " (You)"}
              </div>
            ))}
          </div>
        </div>
      </SidebarContent>
    </Sidebar>
  )
}

function ChatRoom() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const valueRef = useRef<HTMLInputElement>(null)
  const usernameRef = useRef<HTMLInputElement>(null)
  const roomIdRef = useRef<HTMLInputElement>(null)
  const socketRef = useRef<WebSocket | null>(null)

  const [currentUserId, setCurrentUserId] = useState<string>("")
  const [currentUsername, setCurrentUsername] = useState<string>("")
  const [currentRoomId, setCurrentRoomId] = useState<string>("")
  const [connectedUsers, setConnectedUsers] = useState<ConnectedUser[]>([])
  const [isConnected, setIsConnected] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])

  // Get room ID from URL parameters
  const roomFromUrl = searchParams.get("room") || ""

  useEffect(() => {
    if (roomFromUrl) {
      setCurrentRoomId(roomFromUrl)
    }
  }, [roomFromUrl])

  const connectToRoom = () => {
    const username = usernameRef.current?.value?.trim()
    const roomId = roomIdRef.current?.value?.trim() || roomFromUrl

    if (!username || !roomId) {
      alert("Please enter both username and room ID")
      return
    }

    // Update URL with room parameter
    if (roomId !== roomFromUrl) {
      router.push(`?room=${roomId}`)
    }

    const socket = new WebSocket("ws://localhost:8080")
    socketRef.current = socket

    socket.onopen = () => {
      console.log("WebSocket connection established")
      // Join the room
      socket.send(
        JSON.stringify({
          type: "join-room",
          roomId,
          username,
        }),
      )
    }

    socket.onmessage = (event: MessageEvent) => {
      const data = JSON.parse(event.data)
      console.log("Received data:", data)

      if (data.type === "room-joined") {
        setCurrentUserId(data.userId)
        setCurrentUsername(data.username)
        setCurrentRoomId(data.roomId)
        setConnectedUsers(data.connectedUsers)
        setIsConnected(true)
        setMessages([]) // Clear messages when joining new room
        console.log("Joined room:", data.roomId)
      } else if (data.type === "chat-message") {
        setMessages((prevMessages) => [
          ...prevMessages,
          {
            id: prevMessages.length + 1,
            content: data.content,
            role: "system",
            senderId: data.senderId,
            senderUsername: data.senderUsername,
            timestamp: data.timestamp,
          },
        ])
      } else if (data.type === "user-joined") {
        setConnectedUsers((prev) => [...prev, { userId: data.userId, username: data.username }])
      } else if (data.type === "user-left") {
        setConnectedUsers((prev) => prev.filter((user) => user.userId !== data.userId))
      }
    }

    socket.onclose = () => {
      console.log("WebSocket connection closed")
      setIsConnected(false)
    }

    socket.onerror = (error) => {
      console.error("WebSocket error:", error)
      setIsConnected(false)
    }
  }

  const sendMessage = () => {
    const content = valueRef.current?.value?.trim()
    if (!content || !socketRef.current || !isConnected) return

    const message = {
      type: "chat-message",
      content,
    }

    socketRef.current.send(JSON.stringify(message))

    // Add message to local state with "user" role
    setMessages((prevMessages) => [
      ...prevMessages,
      {
        id: prevMessages.length + 1,
        content,
        role: "user",
        senderId: currentUserId,
        senderUsername: currentUsername,
        timestamp: new Date().toISOString(),
      },
    ])

    // Clear input
    if (valueRef.current) {
      valueRef.current.value = ""
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      if (isConnected) {
        sendMessage()
      } else {
        connectToRoom()
      }
    }
  }

  const leaveRoom = () => {
    if (socketRef.current) {
      socketRef.current.close()
    }
    setIsConnected(false)
    setMessages([])
    setConnectedUsers([])
    router.push("/")
  }

  if (!isConnected) {
    return (
      <div className="w-screen h-screen flex justify-center items-center bg-black p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-center">Join Chat Room</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">Username</label>
              <Input ref={usernameRef} placeholder="Enter your username" onKeyPress={handleKeyPress} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Room ID</label>
              <Input
                ref={roomIdRef}
                placeholder="Enter room ID"
                defaultValue={currentRoomId || ""}
                onKeyDown={handleKeyPress}
              />
              <Button
                onClick={() => {
                  const newId = uuidv4()
                  setCurrentRoomId(newId)
                  if (roomIdRef.current) {
                    roomIdRef.current.value = newId
                  }
                }}
                className="w-full mt-2"
                variant="outline"
              >
                Generate Random ID
              </Button>
            </div>
            <Button onClick={connectToRoom} className="w-full">
              Join Room
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="w-screen h-screen bg-black">
      <SidebarProvider >
        <ChatSidebar
          currentRoomId={currentRoomId}
          currentUsername={currentUsername}
          connectedUsers={connectedUsers}
          currentUserId={currentUserId}
          onLeaveRoom={leaveRoom}
        />

        <SidebarInset className="flex flex-col">
          {/* Header with sidebar trigger */}
          <header className="flex h-14 items-center gap-2 border-b border-gray-700 px-4 bg-gray-900">
            <SidebarTrigger className="text-white hover:bg-gray-800" />
            <div className="flex items-center gap-2 text-white">
              <Hash className="h-4 w-4" />
              <span className="font-medium truncate">{currentRoomId}</span>
            </div>
          </header>

          {/* Messages container */}
          <div className="flex-1 overflow-y-auto p-4 ">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex mb-4 ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[70%] p-3 rounded-2xl text-sm ${
                    message.role === "user"
                      ? "bg-blue-600 text-white rounded-br-md"
                      : "bg-white text-gray-800 shadow-sm border border-gray-200 rounded-bl-md"
                  }`}
                >
                  <div className="text-xs opacity-70 mb-1">
                    {message.role === "user" ? "You" : message.senderUsername}
                    {message.timestamp && (
                      <span className="ml-2">{new Date(message.timestamp).toLocaleTimeString()}</span>
                    )}
                  </div>
                  <div className="break-words">{message.content}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Input container */}
          <div className="p-4 border-t border-gray-700 bg-gray-900">
            <div className="flex gap-2">
              <Input
                type="text"
                placeholder="Type your message..."
                ref={valueRef}
                className="flex-1 h-10 text-white bg-gray-800 border-gray-600 focus:border-blue-500"
                onKeyPress={handleKeyPress}
              />
              <Button onClick={sendMessage} className="shrink-0">
                Send
              </Button>
            </div>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </div>
  )
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="w-screen h-screen flex items-center justify-center bg-black text-white">Loading...</div>
      }
    >
      <ChatRoom />
    </Suspense>
  )
}
