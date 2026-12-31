// Ponte entre o navegador (mensagens nativas via stdio) e o Iris-Pass (named pipe).
"use strict"
const net = require("node:net")
const fs = require("node:fs")
const path = require("node:path")

// O app grava o nome do canal ao lado deste arquivo, na pasta do usuário.
const pipeName = () =>
  fs.readFileSync(path.join(__dirname, "pipe.txt"), "utf8").trim()
let socket = null

function send(message) {
  const body = Buffer.from(JSON.stringify(message), "utf8")
  const header = Buffer.alloc(4)
  header.writeUInt32LE(body.length)
  process.stdout.write(Buffer.concat([header, body]))
}

function connection() {
  if (socket) return socket
  const current = net.connect(pipeName())
  const waiting = new Set()
  let buffer = ""
  current.waiting = waiting
  current.setEncoding("utf8")
  current.on("data", (chunk) => {
    buffer += chunk
    let end
    while ((end = buffer.indexOf("\n")) >= 0) {
      const reply = JSON.parse(buffer.slice(0, end))
      buffer = buffer.slice(end + 1)
      waiting.delete(reply.id)
      send(reply)
    }
  })
  current.on("error", () => {})
  current.on("close", () => {
    for (const id of waiting) send({ id, ok: false, error: "app-closed" })
    if (socket === current) socket = null
  })
  socket = current
  return current
}

let input = Buffer.alloc(0)
process.stdin.on("data", (chunk) => {
  input = Buffer.concat([input, chunk])
  while (input.length >= 4) {
    const length = input.readUInt32LE(0)
    if (length > 1000000) process.exit(1)
    if (input.length < 4 + length) return
    const message = JSON.parse(input.subarray(4, 4 + length).toString("utf8"))
    input = input.subarray(4 + length)
    const target = connection()
    target.waiting.add(message.id)
    target.write(`${JSON.stringify(message)}\n`)
  }
})
process.stdin.on("end", () => process.exit(0))
