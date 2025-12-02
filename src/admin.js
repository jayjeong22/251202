import { auth, db, storage } from './firebaseConfig.js';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { collection, query, getDocs, orderBy, where, deleteDoc, doc } from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';

// 관리자 UID 설정 (환경변수에서 불러오기)
const ADMIN_UIDS = import.meta.env.VITE_ADMIN_UIDS
  ? import.meta.env.VITE_ADMIN_UIDS.split(',').map(uid => uid.trim())
  : [];

// 관리자 여부 확인 함수
function isAdmin(user) {
  if (!user || !ADMIN_UIDS.length) return false;
  return ADMIN_UIDS.includes(user.uid);
}

// 전역 변수
let allActivities = []; // 모든 활동 데이터
let selectedDates = new Set(); // 선택된 날짜들
let selectedActivity = null; // 현재 선택된 활동

// 인증 상태 확인 및 접근 제어
onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = 'index.html';
    return;
  }
  
  if (!isAdmin(user)) {
    alert('관리자만 접근할 수 있는 페이지입니다.');
    window.location.href = 'index.html';
    return;
  }
  
  initializeAdminPage(user);
});

// 관리자 페이지 초기화
function initializeAdminPage(user) {
  const adminName = document.getElementById('admin-name');
  if (adminName) {
    adminName.textContent = `관리자: ${user.displayName || user.email}`;
  }
  
  // 로그아웃 버튼 이벤트
  const logoutButton = document.getElementById('admin-logout-button');
  if (logoutButton) {
    logoutButton.addEventListener('click', async () => {
      try {
        await signOut(auth);
        window.location.href = 'index.html';
      } catch (error) {
        console.error('로그아웃 오류:', error);
        alert('로그아웃에 실패했습니다.');
      }
    });
  }
  
  // 데이터 불러오기
  loadAllActivities();
}

// 모든 활동 데이터 불러오기
async function loadAllActivities() {
  try {
    const activitiesRef = collection(db, 'studentActivities');
    const q = query(activitiesRef, orderBy('createdAt', 'desc'));
    const querySnapshot = await getDocs(q);
    
    allActivities = [];
    querySnapshot.forEach((doc) => {
      allActivities.push({
        id: doc.id,
        ...doc.data()
      });
    });
    
    // 날짜 목록 생성 및 표시
    displayDateFilters();
  } catch (error) {
    console.error('데이터 불러오기 오류:', error);
    document.getElementById('date-checkboxes').innerHTML = 
      '<p class="error-text">데이터를 불러오는 중 오류가 발생했습니다.</p>';
  }
}

// 날짜 필터 표시
function displayDateFilters() {
  const dateCheckboxes = document.getElementById('date-checkboxes');
  
  if (allActivities.length === 0) {
    dateCheckboxes.innerHTML = '<p class="empty-text">데이터가 없습니다</p>';
    return;
  }
  
  // 고유한 날짜 추출
  const uniqueDates = [...new Set(allActivities.map(activity => activity.activityDate))];
  uniqueDates.sort().reverse(); // 최신 날짜부터 표시
  
  dateCheckboxes.innerHTML = uniqueDates.map(date => {
    const checked = selectedDates.has(date) ? 'checked' : '';
    return `
      <label class="date-checkbox-label">
        <input type="checkbox" class="date-checkbox" value="${date}" ${checked}>
        <span>${formatDate(date)}</span>
      </label>
    `;
  }).join('');
  
  // 체크박스 이벤트 리스너 추가
  document.querySelectorAll('.date-checkbox').forEach(checkbox => {
    checkbox.addEventListener('change', handleDateFilterChange);
  });
}

// 날짜 형식 변환 (YYYY-MM-DD -> YYYY년 MM월 DD일)
function formatDate(dateString) {
  const [year, month, day] = dateString.split('-');
  return `${year}년 ${month}월 ${day}일`;
}

// 날짜 필터 변경 처리
function handleDateFilterChange(e) {
  const date = e.target.value;
  
  if (e.target.checked) {
    selectedDates.add(date);
  } else {
    selectedDates.delete(date);
  }
  
  // 사용자 목록 업데이트
  displayUserList();
  
  // 선택된 활동이 필터링된 날짜에 없으면 초기화
  if (selectedActivity && !selectedDates.has(selectedActivity.activityDate)) {
    clearActivityDetails();
  }
}

// 사용자 목록 표시
function displayUserList() {
  const userList = document.getElementById('user-list');
  
  if (selectedDates.size === 0) {
    userList.innerHTML = '<p class="empty-text">날짜를 선택해주세요</p>';
    return;
  }
  
  // 선택된 날짜의 활동 필터링
  const filteredActivities = allActivities.filter(activity => 
    selectedDates.has(activity.activityDate)
  );
  
  if (filteredActivities.length === 0) {
    userList.innerHTML = '<p class="empty-text">선택한 날짜에 데이터가 없습니다</p>';
    return;
  }
  
  // 활동 목록 생성
  userList.innerHTML = filteredActivities.map(activity => {
    const timeString = `${activity.activityHour}:${activity.activityMinute}`;
    const isSelected = selectedActivity?.id === activity.id ? 'selected' : '';
    
    return `
      <div class="user-item ${isSelected}" data-activity-id="${activity.id}">
        <div class="user-item-content">
          <span class="user-item-name">${activity.userName}</span>
          <span class="user-item-time">(${activity.activityDate}, ${timeString})</span>
        </div>
        <button class="delete-activity-btn" data-activity-id="${activity.id}" title="삭제">
          🗑️
        </button>
      </div>
    `;
  }).join('');
  
  // 사용자 항목 클릭 이벤트
  document.querySelectorAll('.user-item').forEach(item => {
    item.addEventListener('click', (e) => {
      if (e.target.classList.contains('delete-activity-btn')) {
        return; // 삭제 버튼 클릭은 별도 처리
      }
      
      const activityId = item.dataset.activityId;
      const activity = filteredActivities.find(a => a.id === activityId);
      if (activity) {
        selectActivity(activity);
      }
    });
  });
  
  // 삭제 버튼 이벤트
  document.querySelectorAll('.delete-activity-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation(); // 부모 클릭 이벤트 방지
      const activityId = btn.dataset.activityId;
      const activity = allActivities.find(a => a.id === activityId);
      
      if (activity && confirm(`"${activity.userName}"의 활동을 삭제하시겠습니까?`)) {
        await deleteActivity(activityId, activity);
      }
    });
  });
}

// 활동 선택
function selectActivity(activity) {
  selectedActivity = activity;
  
  // UI 업데이트
  document.querySelectorAll('.user-item').forEach(item => {
    if (item.dataset.activityId === activity.id) {
      item.classList.add('selected');
    } else {
      item.classList.remove('selected');
    }
  });
  
  // 대화 내용 표시
  displayConversation(activity);
  
  // 그림 표시
  displayDrawing(activity);
}

// 대화 내용 표시
function displayConversation(activity) {
  const conversationContent = document.getElementById('conversation-content');
  
  if (!activity.conversation || activity.conversation.length === 0) {
    conversationContent.innerHTML = '<p class="empty-text">대화 내용이 없습니다</p>';
    return;
  }
  
  const conversationHtml = activity.conversation.map(msg => {
    const sender = msg.role === 'user' ? '사용자' : '챗봇';
    const avatar = msg.role === 'user' ? '👤' : '🤖';
    const messageClass = msg.role === 'user' ? 'user-message' : 'bot-message';
    
    return `
      <div class="conversation-message ${messageClass}">
        <div class="conversation-avatar">${avatar}</div>
        <div class="conversation-text">
          <div class="conversation-sender">${sender}</div>
          <div class="conversation-content-text">${msg.content}</div>
        </div>
      </div>
    `;
  }).join('');
  
  conversationContent.innerHTML = `
    <div class="conversation-info">
      <p>대화 시간: ${activity.chatDuration}초</p>
      <p>그림 그리기 시간: ${activity.drawingDuration}초</p>
    </div>
    <div class="conversation-messages">
      ${conversationHtml}
    </div>
  `;
}

// 그림 표시
function displayDrawing(activity) {
  const drawingContent = document.getElementById('drawing-content');
  
  if (!activity.imageUrl) {
    drawingContent.innerHTML = '<p class="empty-text">그림이 없습니다</p>';
    return;
  }
  
  drawingContent.innerHTML = `
    <div class="drawing-image-container">
      <img src="${activity.imageUrl}" alt="학생 그림" class="drawing-image" onerror="this.parentElement.innerHTML='<p class=\\'error-text\\'>이미지를 불러올 수 없습니다</p>'">
    </div>
  `;
}

// 활동 상세 정보 초기화
function clearActivityDetails() {
  selectedActivity = null;
  document.getElementById('conversation-content').innerHTML = '<p class="empty-text">학생을 선택해주세요</p>';
  document.getElementById('drawing-content').innerHTML = '<p class="empty-text">학생을 선택해주세요</p>';
}

// 활동 삭제
async function deleteActivity(activityId, activity) {
  try {
    // Firestore에서 문서 삭제
    await deleteDoc(doc(db, 'studentActivities', activityId));
    
    // Storage에서 이미지 삭제
    if (activity.imageUrl) {
      try {
        // 이미지 URL에서 경로 추출
        const imagePath = extractPathFromUrl(activity.imageUrl);
        if (imagePath) {
          const imageRef = ref(storage, imagePath);
          await deleteObject(imageRef);
        }
      } catch (storageError) {
        console.warn('이미지 삭제 실패 (이미 삭제되었을 수 있음):', storageError);
      }
    }
    
    // 로컬 데이터에서 제거
    allActivities = allActivities.filter(a => a.id !== activityId);
    
    // 선택된 활동이 삭제된 경우 초기화
    if (selectedActivity?.id === activityId) {
      clearActivityDetails();
    }
    
    // UI 업데이트
    displayDateFilters();
    displayUserList();
    
    alert('활동이 삭제되었습니다.');
  } catch (error) {
    console.error('삭제 오류:', error);
    alert('삭제 중 오류가 발생했습니다.');
  }
}

// Storage URL에서 경로 추출
function extractPathFromUrl(url) {
  try {
    // Firebase Storage URL 형식: https://firebasestorage.googleapis.com/v0/b/{bucket}/o/{path}?alt=media&token={token}
    const urlObj = new URL(url);
    const pathMatch = urlObj.pathname.match(/\/o\/(.+)\?/);
    if (pathMatch) {
      return decodeURIComponent(pathMatch[1]);
    }
  } catch (error) {
    console.error('URL 파싱 오류:', error);
  }
  return null;
}
