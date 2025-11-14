class ChatClient {
    constructor() {
        this.websocket = null;
        this.clientName = '';
        this.isConnected = false;
    }

    connect(name) {
        this.clientName = name;

        try {
            // 连接到WebSocket代理服务器
            this.websocket = new WebSocket('ws://localhost:8765');

            this.websocket.onopen = () => {
                console.log('已连接到代理服务器');
                this.isConnected = true;
                this.updateStatus('已连接到服务器', true);

                // 发送客户端名称
                const nameMessage = JSON.stringify({
                    type: 'set_name',
                    name: this.clientName
                });
                console.log('发送名称:', nameMessage);
                this.websocket.send(nameMessage);

                // 启用输入框
                document.getElementById('messageInput').disabled = false;
                document.getElementById('sendButton').disabled = false;
                document.getElementById('messageInput').focus();

                this.addSystemMessage('已连接到聊天室');

                // 设置消息接收处理
                this.setupMessageHandler();
            };

            this.websocket.onclose = () => {
                console.log('连接已关闭');
                this.isConnected = false;
                this.updateStatus('连接已断开', false);
                this.addSystemMessage('连接已断开');

                document.getElementById('messageInput').disabled = true;
                document.getElementById('sendButton').disabled = true;
            };

            this.websocket.onerror = (error) => {
                console.error('WebSocket错误:', error);
                this.updateStatus('连接错误', false);
                this.addSystemMessage('连接发生错误');
            };

        } catch (error) {
            console.error('连接失败:', error);
            alert('连接失败，请确保代理服务器正在运行');
        }
    }

    setupMessageHandler() {
        this.websocket.onmessage = (event) => {
            console.log('收到原始消息:', event.data);

            try {
                const data = JSON.parse(event.data);
                console.log('解析后的数据:', data);

                if (data.type === 'message') {
                    console.log('显示消息:', data.text);
                    this.addMessage(data.text, false);
                }
            } catch (e) {
                console.error('消息解析错误:', e, '原始数据:', event.data);
            }
        };
    }

    sendMessage() {
        const input = document.getElementById('messageInput');
        const message = input.value.trim();

        if (message && this.isConnected) {
            // 生成时间戳
            const timestamp = this.getCurrentTime();

            // 在界面显示自己的消息（不通过WebSocket）
            this.addMessage(`${message}\n${timestamp}`, true);

            // 发送消息到代理服务器（让服务器广播给其他人）
            const messageData = JSON.stringify({
                type: 'message',
                text: message
            });
            console.log('发送消息:', messageData);
            this.websocket.send(messageData);

            // 清空输入框
            input.value = '';
            input.focus();
        }
    }

    addMessage(text, isOwn) {
        console.log('添加消息到界面:', text, 'isOwn:', isOwn);

        const messages = document.getElementById('messages');
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isOwn ? 'own' : 'other'}`;

        if (isOwn) {
            // 自己的消息：不显示名称，只显示内容和时间戳
            const lines = text.split('\n');
            if (lines.length >= 2) {
                const messageContent = lines[0];
                const timestamp = lines[1];

                messageDiv.innerHTML = `
                <div class="message-content">${messageContent}</div>
                <div class="message-time">${timestamp}</div>
            `;
            } else {
                messageDiv.innerHTML = `
                <div class="message-content">${text}</div>
                <div class="message-time">${this.getCurrentTime()}</div>
            `;
            }
        } else {
            // 他人的消息：显示名称、内容和时间戳
            const lines = text.split('\n');
            if (lines.length >= 2) {
                const messageContent = lines[0];
                const timestamp = lines[1];

                messageDiv.innerHTML = `
                <div class="message-sender">${this.extractSenderName(messageContent)}</div>
                <div class="message-content">${this.extractMessageContent(messageContent)}</div>
                <div class="message-time">${timestamp}</div>
            `;
            } else {
                // 系统消息
                messageDiv.innerHTML = `<div class="message-content">${text}</div>`;
            }
        }

        messages.appendChild(messageDiv);
        messages.scrollTop = messages.scrollHeight;
    }

    extractSenderName(messageContent) {
        // 从消息内容中提取发送者名称
        const match = messageContent.match(/^([^:]+):/);
        return match ? match[1] : '未知用户';
    }

    extractMessageContent(messageContent) {
        // 提取消息内容（去掉发送者名称）
        const match = messageContent.match(/^[^:]+:\s*(.*)$/);
        return match ? match[1] : messageContent;
    }

    getCurrentTime() {
        // 获取当前时间，格式化为 [HH:MM:SS]
        const now = new Date();
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const seconds = String(now.getSeconds()).padStart(2, '0');
        return `[${hours}:${minutes}:${seconds}]`;
    }

    addSystemMessage(text) {
        console.log('添加系统消息:', text);

        const messages = document.getElementById('messages');
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message system';
        messageDiv.textContent = text;

        messages.appendChild(messageDiv);
        messages.scrollTop = messages.scrollHeight;
    }

    updateStatus(text, isConnected) {
        const status = document.getElementById('status');
        status.textContent = text;
        status.className = `status ${isConnected ? 'connected' : 'disconnected'}`;
    }

    disconnect() {
        if (this.websocket) {
            this.websocket.send(JSON.stringify({
                type: 'exit'
            }));
            this.websocket.close();
        }
    }
}

// 创建全局聊天客户端实例
const chatClient = new ChatClient();

// 连接函数
function connect() {
    const nameInput = document.getElementById('nameInput');
    const name = nameInput.value.trim();

    if (!name) {
        alert('请输入昵称');
        return;
    }

    // 切换到聊天界面
    document.getElementById('loginSection').style.display = 'none';
    document.getElementById('chatSection').style.display = 'flex';

    // 连接服务器
    chatClient.connect(name);
}

// 发送消息函数
function sendMessage() {
    chatClient.sendMessage();
}

// 回车键发送消息
document.getElementById('messageInput').addEventListener('keypress', function (e) {
    if (e.key === 'Enter') {
        sendMessage();
    }
});

// 页面关闭时断开连接
window.addEventListener('beforeunload', () => {
    chatClient.disconnect();
});

// 导出到全局，方便调试
window.chatClient = chatClient;
window.simulateMessage = function (text) {
    const event = {
        data: JSON.stringify({
            type: 'message',
            text: text
        })
    };

    if (chatClient.websocket && chatClient.websocket.onmessage) {
        chatClient.websocket.onmessage(event);
    }
};