import { auth, storage, db } from './firebaseConfig.js';
import { onAuthStateChanged } from 'firebase/auth';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { collection, addDoc } from 'firebase/firestore';

// ChatGPT API 설정
const CHATGPT_API_KEY = import.meta.env.VITE_CHATGPT_API_KEY;
const CHATGPT_API_URL = 'https://api.openai.com/v1/chat/completions';

// 상태 관리
let turnCount = 0;
let conversationHistory = [
  {
    role: 'system',
    content: '당신은 초등학생의 친구처럼 따뜻하고 친근하게 대화하는 상담 챗봇입니다. 학생이 학교에서 보낸 하루에 대해 이야기할 때 공감하고 격려하며, 자연스럽게 대화를 이어가세요. 대화는 3~7턴 정도로 적절히 마무리할 수 있도록 도와주세요.'
  }
];

// 대화 내역 저장 (Firestore용)
let conversationMessages = [];

// 시간 추적
let chatStartTime = null; // 첫 메시지 전송 시간
let chatEndTime = null; // 대화 끝내기 버튼 클릭 시간
let drawingStartTime = null; // 그림 그리기 화면 전환 시간
let submitTime = null; // 제출 버튼 클릭 시간

// 현재 사용자 정보
let currentUser = null;

// DOM 요소
const chatbotScreen = document.getElementById('chatbot-screen');
const drawingScreen = document.getElementById('drawing-screen');
const chatMessages = document.getElementById('chat-messages');
const userInput = document.getElementById('user-input');
const sendButton = document.getElementById('send-button');
const endChatButton = document.getElementById('end-chat-button');
const turnCountSpan = document.getElementById('turn-count');
const drawingCanvas = document.getElementById('drawing-canvas');
const clearButton = document.getElementById('clear-button');
const submitDrawingButton = document.getElementById('submit-drawing-button');
const userNameStudent = document.getElementById('user-name-student');
const userEmailStudent = document.getElementById('user-email-student');
const userAvatarStudent = document.getElementById('user-avatar-student');

// 초기화
document.addEventListener('DOMContentLoaded', () => {
  // Firebase 인증 상태 확인
  onAuthStateChanged(auth, (user) => {
    if (user) {
      currentUser = user;
      displayUserInfo(user);
      initializeChatbot();
      initializeDrawing();
    } else {
      // 로그인되지 않은 경우 메인 페이지로 리다이렉트
      window.location.href = 'index.html';
    }
  });
});

// 사용자 정보 표시
function displayUserInfo(user) {
  userNameStudent.textContent = user.displayName || '사용자';
  userEmailStudent.textContent = user.email || '';
  
  if (user.photoURL) {
    userAvatarStudent.innerHTML = `<img src="${user.photoURL}" alt="프로필 사진" class="avatar-image-small">`;
  } else {
    userAvatarStudent.textContent = user.displayName?.charAt(0) || '👤';
  }
}

// 챗봇 초기화
function initializeChatbot() {
  sendButton.addEventListener('click', handleSendMessage);
  userInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  });
  
  endChatButton.addEventListener('click', () => {
    if (turnCount >= 3) {
      chatEndTime = Date.now();
      switchToDrawingScreen();
    }
  });
  
  // 초기 봇 메시지를 대화 내역에 추가
  conversationMessages.push({
    role: 'bot',
    content: '안녕! 오늘 학교에서 하루는 어땠어? 어떤 일이 있었는지 이야기해줄 수 있을까?',
    timestamp: new Date()
  });
}

// 메시지 전송 처리
async function handleSendMessage() {
  const message = userInput.value.trim();
  
  if (!message) return;
  
  if (!CHATGPT_API_KEY) {
    alert('ChatGPT API Key가 설정되지 않았습니다. .env 파일에 VITE_CHATGPT_API_KEY를 설정해주세요.');
    return;
  }
  
  // 첫 메시지 전송 시 시간 기록
  if (chatStartTime === null) {
    chatStartTime = Date.now();
  }
  
  // 사용자 메시지 추가
  addMessage(message, 'user');
  userInput.value = '';
  sendButton.disabled = true;
  
  // 대화 기록에 추가
  conversationHistory.push({
    role: 'user',
    content: message
  });
  
  // 대화 내역 저장용 메시지 추가
  conversationMessages.push({
    role: 'user',
    content: message,
    timestamp: new Date()
  });
  
  turnCount++;
  updateTurnCount();
  
  // ChatGPT API 호출
  try {
    const response = await fetchChatGPTResponse();
    addMessage(response, 'bot');
    conversationHistory.push({
      role: 'assistant',
      content: response
    });
    
    // 대화 내역 저장용 메시지 추가
    conversationMessages.push({
      role: 'bot',
      content: response,
      timestamp: new Date()
    });
  } catch (error) {
    console.error('ChatGPT API 오류:', error);
    const errorMessage = '죄송해요, 잠시 문제가 생겼어요. 다시 시도해볼까요?';
    addMessage(errorMessage, 'bot');
    conversationMessages.push({
      role: 'bot',
      content: errorMessage,
      timestamp: new Date()
    });
  } finally {
    sendButton.disabled = false;
    userInput.focus();
  }
}

// ChatGPT API 호출
async function fetchChatGPTResponse() {
  const response = await fetch(CHATGPT_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${CHATGPT_API_KEY}`
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: conversationHistory,
      temperature: 0.7,
      max_tokens: 300
    })
  });
  
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `API 오류: ${response.status}`);
  }
  
  const data = await response.json();
  return data.choices[0].message.content.trim();
}

// 메시지 추가
function addMessage(text, sender) {
  const messageDiv = document.createElement('div');
  messageDiv.className = `message ${sender}-message`;
  
  const avatar = document.createElement('div');
  avatar.className = 'message-avatar';
  avatar.textContent = sender === 'user' ? '👤' : '🤖';
  
  const content = document.createElement('div');
  content.className = 'message-content';
  content.textContent = text;
  
  messageDiv.appendChild(avatar);
  messageDiv.appendChild(content);
  
  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// 대화 횟수 업데이트
function updateTurnCount() {
  turnCountSpan.textContent = turnCount;
  
  // 3턴 이상이면 "대화 끝내기" 버튼 활성화
  if (turnCount >= 3) {
    endChatButton.disabled = false;
    endChatButton.style.opacity = '1';
  }
  
  // 7턴이면 자동으로 그림 그리기 화면으로 전환
  if (turnCount >= 7) {
    chatEndTime = Date.now();
    setTimeout(() => {
      switchToDrawingScreen();
    }, 2000);
  }
}

// 그림 그리기 화면으로 전환
function switchToDrawingScreen() {
  chatbotScreen.classList.remove('active');
  drawingScreen.classList.add('active');
  drawingStartTime = Date.now();
}

// 그림 그리기 초기화
function initializeDrawing() {
  const ctx = drawingCanvas.getContext('2d');
  let isDrawing = false;
  let lastX = 0;
  let lastY = 0;
  
  // 캔버스 크기 조정 (반응형)
  function resizeCanvas() {
    const container = drawingCanvas.parentElement;
    const maxWidth = Math.min(800, container.clientWidth - 4 * 16); // padding 고려
    const aspectRatio = 800 / 600;
    
    drawingCanvas.width = maxWidth;
    drawingCanvas.height = maxWidth / aspectRatio;
    
    // 선 스타일 재설정
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }
  
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  
  // 그리기 시작
  function startDrawing(e) {
    isDrawing = true;
    const rect = drawingCanvas.getBoundingClientRect();
    lastX = e.clientX - rect.left;
    lastY = e.clientY - rect.top;
  }
  
  // 그리기 중
  function draw(e) {
    if (!isDrawing) return;
    
    const rect = drawingCanvas.getBoundingClientRect();
    const currentX = e.clientX - rect.left;
    const currentY = e.clientY - rect.top;
    
    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(currentX, currentY);
    ctx.stroke();
    
    lastX = currentX;
    lastY = currentY;
  }
  
  // 그리기 종료
  function stopDrawing() {
    isDrawing = false;
  }
  
  // 마우스 이벤트
  drawingCanvas.addEventListener('mousedown', startDrawing);
  drawingCanvas.addEventListener('mousemove', draw);
  drawingCanvas.addEventListener('mouseup', stopDrawing);
  drawingCanvas.addEventListener('mouseout', stopDrawing);
  
  // 터치 이벤트 (모바일 지원)
  drawingCanvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const touch = e.touches[0];
    const mouseEvent = new MouseEvent('mousedown', {
      clientX: touch.clientX,
      clientY: touch.clientY
    });
    drawingCanvas.dispatchEvent(mouseEvent);
  });
  
  drawingCanvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    const touch = e.touches[0];
    const mouseEvent = new MouseEvent('mousemove', {
      clientX: touch.clientX,
      clientY: touch.clientY
    });
    drawingCanvas.dispatchEvent(mouseEvent);
  });
  
  drawingCanvas.addEventListener('touchend', (e) => {
    e.preventDefault();
    const mouseEvent = new MouseEvent('mouseup', {});
    drawingCanvas.dispatchEvent(mouseEvent);
  });
  
  // 지우기 버튼
  clearButton.addEventListener('click', () => {
    if (confirm('그림을 모두 지우시겠어요?')) {
      ctx.clearRect(0, 0, drawingCanvas.width, drawingCanvas.height);
    }
  });
  
  // 제출 버튼
  submitDrawingButton.addEventListener('click', async () => {
    submitTime = Date.now();
    submitDrawingButton.disabled = true;
    submitDrawingButton.textContent = '제출 중...';
    
    try {
      // 그림을 jpg로 변환
      const imageDataUrl = drawingCanvas.toDataURL('image/jpeg', 0.9);
      
      // Storage에 이미지 업로드
      const imageUrl = await uploadDrawingToStorage(imageDataUrl);
      
      // Firestore에 데이터 저장
      await saveDataToFirestore(imageUrl);
      
      alert('그림이 성공적으로 제출되었습니다! 🎉');
      
      // 제출 후 초기화 또는 완료 화면 표시
      // 필요시 여기에 추가 로직 구현
      
    } catch (error) {
      console.error('제출 오류:', error);
      alert('제출 중 오류가 발생했습니다. 다시 시도해주세요.');
      submitDrawingButton.disabled = false;
      submitDrawingButton.textContent = '제출하기';
    }
  });
}

// 그림을 Storage에 업로드
async function uploadDrawingToStorage(imageDataUrl) {
  // Data URL을 Blob으로 변환
  const response = await fetch(imageDataUrl);
  const blob = await response.blob();
  
  // 파일명 생성 (사용자ID_타임스탬프.jpg)
  const timestamp = Date.now();
  const fileName = `${currentUser.uid}_${timestamp}.jpg`;
  const storageRef = ref(storage, `drawings/${fileName}`);
  
  // 업로드
  await uploadBytes(storageRef, blob);
  
  // 다운로드 URL 가져오기
  const downloadURL = await getDownloadURL(storageRef);
  return downloadURL;
}

// Firestore에 데이터 저장
async function saveDataToFirestore(imageUrl) {
  const now = new Date();
  
  // 날짜와 시간 분리
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hour = String(now.getHours()).padStart(2, '0');
  const minute = String(now.getMinutes()).padStart(2, '0');
  
  // 시간 계산 (밀리초를 초로 변환)
  const chatDuration = chatStartTime && chatEndTime 
    ? Math.round((chatEndTime - chatStartTime) / 1000) 
    : 0;
  
  const drawingDuration = drawingStartTime && submitTime
    ? Math.round((submitTime - drawingStartTime) / 1000)
    : 0;
  
  const data = {
    userName: currentUser.displayName || '사용자',
    userEmail: currentUser.email || '',
    chatDuration: chatDuration, // 초 단위
    drawingDuration: drawingDuration, // 초 단위
    conversation: conversationMessages.map(msg => ({
      role: msg.role,
      content: msg.content,
      timestamp: msg.timestamp
    })),
    activityDate: `${year}-${month}-${day}`,
    activityHour: hour,
    activityMinute: minute,
    imageUrl: imageUrl,
    createdAt: now,
    userId: currentUser.uid
  };
  
  try {
    const docRef = await addDoc(collection(db, 'studentActivities'), data);
    console.log('데이터 저장 완료:', docRef.id);
    return docRef.id;
  } catch (error) {
    console.error('Firestore 저장 오류:', error);
    throw error;
  }
}
