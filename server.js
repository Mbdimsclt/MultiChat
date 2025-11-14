const WebSocket = require('ws');
const express = require('express');
const path = require('path');

class ChatServer {
    constructor() {
        this.webClients = new Map(); // 使用 Map 存储客户端
        this.app = express();
        this.setupExpress();
        this.setupWebSocket();
    }

    setupExpress() {
        // 提供静态文件（HTML、CSS、JS）
        this.app.use(express.static(path.join(__dirname, '.')));
        
        this.app.get('/', (req, res) => {
            res.sendFile(path.join(__dirname, 'index.html'));
        });

        this.server = this.app.listen(8765, () => {
            console.log('='.repeat(50));
            console.log('Node.js 聊天服务器已启动');
            console.log('监听: http://localhost:8765');
            console.log('='.repeat(50));
        });
    }

    setupWebSocket() {
        this.wss = new WebSocket.Server({ server: this.server });

        this.wss.on('connection', (ws, req) => {
            const clientAddress = req.socket.remoteAddress;
            console.log(`新的客户端连接: ${clientAddress}`);

            const clientInfo = {
                socket: ws,
                name: 'Unknown',
                address: clientAddress
            };

            // 添加到客户端列表
            this.webClients.set(ws, clientInfo);
            console.log(`客户端已添加，总数: ${this.webClients.size}`);

            // 设置消息处理
            ws.on('message', (data) => {
                this.handleMessage(ws, data.toString());
            });

            // 处理连接关闭
            ws.on('close', () => {
                this.handleDisconnect(ws);
            });

            // 处理错误
            ws.on('error', (error) => {
                console.log(`客户端错误: ${error}`);
                this.handleDisconnect(ws);
            });
        });
    }

    handleMessage(ws, data) {
        try {
            const clientInfo = this.webClients.get(ws);
            if (!clientInfo) return;

            const message = JSON.parse(data);
            console.log(`收到消息: ${JSON.stringify(message)}`);

            switch (message.type) {
                case 'set_name':
                    const oldName = clientInfo.name;
                    clientInfo.name = message.name;
                    console.log(`客户端名称: ${message.name}`);

                    // 如果是从 Unknown 改名，广播加入消息
                    if (oldName === 'Unknown') {
                        this.broadcastToAll(`系统: ${clientInfo.name} 加入了聊天`);
                    }
                    break;

                case 'message':
                    const timestamp = this.getCurrentTimestamp();
                    const fullMessage = `${clientInfo.name}: ${message.text}\n${timestamp}`;
                    this.broadcastToOthers(fullMessage, ws);
                    break;

                case 'exit':
                    this.handleDisconnect(ws);
                    break;
            }
        } catch (error) {
            console.error('消息处理错误:', error);
        }
    }

    handleDisconnect(ws) {
        const clientInfo = this.webClients.get(ws);
        if (clientInfo) {
            // 广播离开消息
            if (clientInfo.name !== 'Unknown') {
                this.broadcastToAll(`系统: ${clientInfo.name} 离开了聊天`);
            }
            
            this.webClients.delete(ws);
            console.log(`客户端断开，总数: ${this.webClients.size}`);
        }
    }

    broadcastToAll(message) {
        console.log(`广播消息: ${message}`);
        
        const response = JSON.stringify({
            type: 'message',
            text: message
        });

        this.webClients.forEach((clientInfo, ws) => {
            if (ws.readyState === WebSocket.OPEN) {
                try {
                    ws.send(response);
                    console.log(`✓ 发送给 ${clientInfo.name}`);
                } catch (error) {
                    console.log(`✗ 发送给 ${clientInfo.name} 失败: ${error}`);
                }
            }
        });
    }

    broadcastToOthers(message, senderWs) {
        console.log(`广播消息: ${message}`);
        
        const response = JSON.stringify({
            type: 'message',
            text: message
        });

        this.webClients.forEach((clientInfo, ws) => {
            // 跳过发送者自己
            if (ws !== senderWs && ws.readyState === WebSocket.OPEN) {
                try {
                    ws.send(response);
                    console.log(`✓ 发送给 ${clientInfo.name}`);
                } catch (error) {
                    console.log(`✗ 发送给 ${clientInfo.name} 失败: ${error}`);
                }
            }
        });
    }

    getCurrentTimestamp() {
        const now = new Date();
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const seconds = String(now.getSeconds()).padStart(2, '0');
        return `[${hours}:${minutes}:${seconds}]`;
    }
}

// 启动服务器
const chatServer = new ChatServer();