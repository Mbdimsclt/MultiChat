import socket
import threading
import json
import time
import hashlib
import base64
import re

class TestProxy:
    def __init__(self):
        self.web_clients = []
        self.lock = threading.Lock()
        
    def start(self):
        """启动测试代理服务器"""
        server_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        server_socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server_socket.bind(('0.0.0.0', 8765))
        server_socket.listen(5)
        
        print("=" * 50)
        print("测试代理服务器已启动")
        print("监听: 0.0.0.0:8765")
        print("=" * 50)
        
        while True:
            try:
                client_socket, client_address = server_socket.accept()
                print(f"新的客户端连接: {client_address}")
                
                client_thread = threading.Thread(
                    target=self.handle_client,
                    args=(client_socket, client_address)
                )
                client_thread.daemon = True
                client_thread.start()
                
            except Exception as e:
                print(f"接受连接错误: {e}")
    
    def handle_client(self, web_socket, client_address):
        """处理客户端连接"""
        try:
            # WebSocket握手
            if not self.websocket_handshake(web_socket):
                return
                
            print("WebSocket握手成功")
            
            client_info = {
                'socket': web_socket,
                'name': 'Unknown',
                'address': client_address
            }
            
            # 添加到客户端列表
            with self.lock:
                self.web_clients.append(client_info)
            print(f"客户端已添加，总数: {len(self.web_clients)}")
            
            # 处理消息
            while True:
                frame = self.receive_websocket_frame(web_socket)
                if not frame:
                    break
                
                data = json.loads(frame)
                print(f"收到消息: {data}")
                
                if data["type"] == "set_name":
                    old_name = client_info['name']
                    client_info['name'] = data["name"]
                    print(f"客户端名称: {data['name']}")
                    
                    # 如果是从Unknown改名，广播加入消息
                    if old_name == 'Unknown':
                        self.broadcast_to_all(f"系统: {client_info['name']} 加入了聊天")
                    
                elif data["type"] == "message":
                    # 生成时间戳
                    timestamp = self.get_current_timestamp()
                    # 广播消息给其他客户端（不包括自己）
                    full_message = f"{client_info['name']}: {data['text']}\n{timestamp}"
                    self.broadcast_to_others(full_message, client_info)
                    
        except Exception as e:
            print(f"客户端处理错误: {e}")
        finally:
            with self.lock:
                if client_info in self.web_clients:
                    self.web_clients.remove(client_info)
            web_socket.close()
            print(f"客户端断开，总数: {len(self.web_clients)}")
    
    def broadcast_to_all(self, message):
        """广播消息给所有客户端（包括自己）"""
        print(f"广播消息: {message}")
        
        with self.lock:
            for client in self.web_clients:
                try:
                    response = json.dumps({
                        "type": "message",
                        "text": message
                    })
                    self.send_websocket_frame(client['socket'], response)
                    print(f"✓ 发送给 {client['name']}")
                except Exception as e:
                    print(f"✗ 发送给 {client['name']} 失败: {e}")

    def broadcast_to_others(self, message, sender_client):
        """广播消息给其他客户端（不包括发送者自己）"""
        print(f"广播消息: {message}")
        
        with self.lock:
            for client in self.web_clients:
                # 跳过发送者自己
                if client['socket'] == sender_client['socket']:
                    continue
                    
                try:
                    response = json.dumps({
                        "type": "message",
                        "text": message
                    })
                    self.send_websocket_frame(client['socket'], response)
                    print(f"✓ 发送给 {client['name']}")
                except Exception as e:
                    print(f"✗ 发送给 {client['name']} 失败: {e}")

    def get_current_timestamp(self):
        """获取当前时间戳"""
        from datetime import datetime
        return datetime.now().strftime("[%H:%M:%S]")
    
    def websocket_handshake(self, web_socket):
        """WebSocket握手"""
        try:
            data = web_socket.recv(1024).decode('utf-8')
            lines = data.split('\r\n')
            
            websocket_key = ""
            for line in lines:
                if line.startswith('Sec-WebSocket-Key:'):
                    websocket_key = line.split(': ')[1]
                    break
            
            response_key = base64.b64encode(
                hashlib.sha1(
                    (websocket_key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()
                ).digest()
            ).decode()
            
            handshake_response = (
                "HTTP/1.1 101 Switching Protocols\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                f"Sec-WebSocket-Accept: {response_key}\r\n"
                "\r\n"
            )
            
            web_socket.send(handshake_response.encode())
            return True
            
        except Exception as e:
            print(f"握手错误: {e}")
            return False
    
    def receive_websocket_frame(self, web_socket):
        """接收WebSocket帧"""
        try:
            header = web_socket.recv(2)
            if len(header) < 2:
                return None
            
            payload_length = header[1] & 0x7F
            
            if payload_length == 126:
                extended_length = web_socket.recv(2)
                payload_length = int.from_bytes(extended_length, 'big')
            elif payload_length == 127:
                extended_length = web_socket.recv(8)
                payload_length = int.from_bytes(extended_length, 'big')
            
            mask_key = web_socket.recv(4)
            payload = web_socket.recv(payload_length)
            
            decoded = bytearray()
            for i in range(len(payload)):
                decoded.append(payload[i] ^ mask_key[i % 4])
            
            return decoded.decode('utf-8')
            
        except Exception as e:
            print(f"帧接收错误: {e}")
            return None
    
    def send_websocket_frame(self, web_socket, message):
        """发送WebSocket帧"""
        try:
            message_bytes = message.encode('utf-8')
            length = len(message_bytes)
            
            frame = bytearray()
            frame.append(0x81)  # 文本帧
            
            if length <= 125:
                frame.append(length)
            else:
                frame.append(126)
                frame.extend(length.to_bytes(2, 'big'))
            
            frame.extend(message_bytes)
            web_socket.send(bytes(frame))
            
        except Exception as e:
            print(f"帧发送错误: {e}")
            raise e

if __name__ == "__main__":
    proxy = TestProxy()
    proxy.start()