import { auth, googleProvider } from './firebaseConfig.js';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';

// 관리자 UID 설정 (환경변수에서 불러오기)
const ADMIN_UIDS = import.meta.env.VITE_ADMIN_UIDS
  ? import.meta.env.VITE_ADMIN_UIDS.split(',').map(uid => uid.trim())
  : [];

// 관리자 여부 확인 함수
function isAdmin(user) {
  if (!user || !ADMIN_UIDS.length) return false;
  return ADMIN_UIDS.includes(user.uid);
}

// DOM 요소
const loginSection = document.getElementById('login-section');
const authenticatedSection = document.getElementById('authenticated-section');
const googleLoginButton = document.getElementById('google-login-button');
const logoutButton = document.getElementById('logout-button');
const userAvatar = document.getElementById('user-avatar');
const userName = document.getElementById('user-name');
const teacherMonitorButton = document.getElementById('teacher-monitor-button');

// Google 로그인 처리
googleLoginButton.addEventListener('click', async () => {
  try {
    googleLoginButton.disabled = true;
    googleLoginButton.textContent = '로그인 중...';
    
    const result = await signInWithPopup(auth, googleProvider);
    console.log('로그인 성공:', result.user);
  } catch (error) {
    console.error('로그인 오류:', error);
    alert('로그인에 실패했습니다. 다시 시도해주세요.');
    googleLoginButton.disabled = false;
    googleLoginButton.innerHTML = '<span class="google-icon">🔐</span><span class="google-text">Google로 로그인하기</span>';
  }
});

// 로그아웃 처리
logoutButton.addEventListener('click', async () => {
  try {
    await signOut(auth);
    console.log('로그아웃 성공');
  } catch (error) {
    console.error('로그아웃 오류:', error);
    alert('로그아웃에 실패했습니다.');
  }
});

// 인증 상태 변경 감지
onAuthStateChanged(auth, (user) => {
  if (user) {
    // 로그인된 경우
    showAuthenticatedUI(user);
  } else {
    // 로그인되지 않은 경우
    showLoginUI();
  }
});

// 로그인 UI 표시
function showLoginUI() {
  loginSection.style.display = 'block';
  authenticatedSection.style.display = 'none';
  googleLoginButton.disabled = false;
  googleLoginButton.innerHTML = '<span class="google-icon">🔐</span><span class="google-text">Google로 로그인하기</span>';
}

// 인증된 UI 표시
function showAuthenticatedUI(user) {
  loginSection.style.display = 'none';
  authenticatedSection.style.display = 'block';
  
  // 사용자 정보 표시
  if (user.photoURL) {
    userAvatar.innerHTML = `<img src="${user.photoURL}" alt="프로필 사진" class="avatar-image">`;
  } else {
    userAvatar.textContent = user.displayName?.charAt(0) || '👤';
  }
  
  userName.textContent = user.displayName || user.email || '사용자';
  
  // 관리자 여부에 따라 교사 모니터링 버튼 표시/숨김
  if (isAdmin(user)) {
    teacherMonitorButton.style.display = 'flex';
  } else {
    teacherMonitorButton.style.display = 'none';
  }
}

