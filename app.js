import { initializeApp } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-auth.js";
import { getFirestore, collection, addDoc, query, orderBy, onSnapshot, serverTimestamp, getDocs, where, doc, getDoc, setDoc, updateDoc, arrayUnion, arrayRemove, deleteDoc, limit } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";
import { getStorage, ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-storage.js";

const firebaseConfig = {
    apiKey: "AIzaSyA-b0bZqlX-BTAcvwYCXE_PVqvNQuGN8Sw",
    authDomain: "hsuiqn.firebaseapp.com",
    projectId: "hsuiqn",
    storageBucket: "hsuiqn.firebasestorage.app",
    messagingSenderId: "946547783390",
    appId: "1:946547783390:web:5ce4d63a53c9835e5c344f"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth();
const db = getFirestore();
const storage = getStorage();

let currentUser = null;
let currentChatUser = null;
let currentGroup = null;
let unsubscribeMessages = null;
let allUsers = [];
let allFriends = [];
let allGroups = [];

// ========== دوال مساعدة ==========
async function getUserIP() {
    try {
        const res = await fetch('https://api.ipify.org?format=json');
        const data = await res.json();
        let ip = data.ip;
        let numbers = ip.split('.').map(n => parseInt(n).toString().padStart(3, '0'));
        return numbers.join('');
    } catch(e) { 
        return Math.floor(Math.random() * 999999).toString().padStart(6, '0'); 
    }
}

function showToast(msg) {
    let toast = document.getElementById('toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toast';
        toast.className = 'toast';
        document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.display = 'block';
    setTimeout(() => { toast.style.display = 'none'; }, 2000);
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

function getChatId(u1, u2) {
    return [u1, u2].sort().join('_');
}

function formatTime(date) {
    if (!date) return '';
    let d = date.toDate ? date.toDate() : new Date(date);
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

function playSound(type) {
    let soundToggle = document.getElementById('soundToggle');
    if (soundToggle && !soundToggle.checked) return;
    let audio = new Audio();
    audio.src = 'data:audio/wav;base64,U3RlYWx0aCBiYXNlNjQgYXVkaW8gZGF0YQ==';
    audio.play().catch(() => {});
}

async function updateUserStatus(isOnline) {
    if (!currentUser?.uid) return;
    await setDoc(doc(db, "users", currentUser.uid), { 
        online: isOnline, 
        lastSeen: serverTimestamp() 
    }, { merge: true });
}

// ========== تسجيل الدخول وإنشاء حساب ==========
document.getElementById('loginBtn')?.addEventListener('click', async () => {
    let email = document.getElementById('loginEmail').value;
    let pass = document.getElementById('loginPass').value;
    if (!email || !pass) { showToast('املأ جميع الحقول'); return; }
    try {
        let res = await signInWithEmailAndPassword(auth, email, pass);
        currentUser = res.user;
        await updateUserStatus(true);
        afterLogin();
        showToast('تم تسجيل الدخول');
    } catch(e) { showToast(e.message); }
});

document.getElementById('signupBtn')?.addEventListener('click', async () => {
    let name = document.getElementById('signupName').value;
    let email = document.getElementById('signupEmail').value;
    let pass = document.getElementById('signupPass').value;
    let confirm = document.getElementById('signupConfirm').value;
    if (!name || !email || !pass) { showToast('املأ جميع الحقول'); return; }
    if (pass !== confirm) { showToast('كلمة المرور غير متطابقة'); return; }
    try {
        let res = await createUserWithEmailAndPassword(auth, email, pass);
        currentUser = res.user;
        await updateProfile(currentUser, { displayName: name });
        let userIP = await getUserIP();
        await setDoc(doc(db, "users", currentUser.uid), {
            name: name, email: email, ip: userIP, online: true, avatar: '',
            friends: [], friendRequests: [], groups: [], createdAt: serverTimestamp()
        });
        afterLogin();
        showToast('تم إنشاء الحساب');
    } catch(e) { showToast(e.message); }
});

// ========== تحميل البيانات ==========
async function afterLogin() {
    document.getElementById('loginScreen').style.display = 'none';
    document.getElementById('mainScreen').style.display = 'flex';
    document.getElementById('sidebarName').innerText = currentUser.displayName || currentUser.email.split('@')[0];
    
    let ip = await getUserIP();
    document.getElementById('userIpDisplay').innerHTML = `🌐 IP: ${ip}`;
    
    await updateUserStatus(true);
    await loadAllUsers();
    await loadFriends();
    await loadGroups();
    await loadChats();
    await loadSuggestions();
    startGlobalSearch();
}

async function loadAllUsers() {
    let q = query(collection(db, "users"), where("email", "!=", currentUser.email));
    let snap = await getDocs(q);
    allUsers = [];
    snap.forEach(doc => { allUsers.push({ id: doc.id, ...doc.data() }); });
}

// ========== البحث العام ==========
function startGlobalSearch() {
    let searchInput = document.getElementById('globalSearch');
    let resultsDiv = document.getElementById('globalSearchResults');
    if (!searchInput) return;
    
    searchInput.addEventListener('input', () => {
        let term = searchInput.value.toLowerCase();
        if (!term) { resultsDiv.classList.remove('show'); return; }
        
        let filtered = allUsers.filter(u => {
            let name = (u.name || '').toLowerCase();
            let email = (u.email || '').toLowerCase();
            let ip = (u.ip || '').toLowerCase();
            return name.includes(term) || email.includes(term) || ip.includes(term);
        });
        
        if (filtered.length === 0) {
            resultsDiv.innerHTML = '<div style="padding:12px">لا يوجد نتائج</div>';
        } else {
            resultsDiv.innerHTML = filtered.map(u => `
                <div style="padding:12px;border-bottom:1px solid var(--border);cursor:pointer" onclick="window.sendFriendRequest('${u.id}')">
                    <strong>${escapeHtml(u.name || u.email)}</strong><br>
                    <span style="font-size:11px">📧 ${u.email} | 🌐 IP: ${u.ip}</span>
                </div>
            `).join('');
        }
        resultsDiv.classList.add('show');
    });
    
    document.addEventListener('click', (e) => {
        if (searchInput && !searchInput.contains(e.target)) resultsDiv.classList.remove('show');
    });
}

// ========== اقتراحات الأصدقاء ==========
async function loadSuggestions() {
    let friendsIds = allFriends.map(f => f.id);
    let suggestions = allUsers.filter(u => !friendsIds.includes(u.id)).slice(0, 8);
    let container = document.getElementById('suggestionsList');
    if (!container) return;
    
    if (suggestions.length === 0) {
        container.innerHTML = '<div class="empty-state">لا توجد اقتراحات</div>';
        return;
    }
    
    container.innerHTML = '';
    for (let s of suggestions) {
        container.innerHTML += `
            <div class="suggestion-item">
                <div class="chat-info">
                    <div class="chat-name">${escapeHtml(s.name || s.email)}</div>
                    <div class="chat-message">🌐 IP: ${s.ip}</div>
                </div>
                <button class="add-friend-btn" onclick="window.sendFriendRequest('${s.id}')">➕ إضافة</button>
            </div>
        `;
    }
}

// ========== نظام الأصدقاء ==========
window.sendFriendRequest = async function(uid) {
    try {
        await updateDoc(doc(db, "users", uid), { friendRequests: arrayUnion(currentUser.uid) });
        showToast('تم إرسال طلب الصداقة');
        playSound('notification');
    } catch(e) { showToast('خطأ: ' + e.message); }
};

async function loadFriends() {
    let userDoc = await getDoc(doc(db, "users", currentUser.uid));
    let friendIds = userDoc.data()?.friends || [];
    let requests = userDoc.data()?.friendRequests || [];
    
    allFriends = [];
    for (let id of friendIds) {
        let fDoc = await getDoc(doc(db, "users", id));
        if (fDoc.exists()) allFriends.push({ id: id, ...fDoc.data() });
    }
    
    let friendsDiv = document.getElementById('friendsList');
    if (friendsDiv) {
        if (allFriends.length === 0) {
            friendsDiv.innerHTML = '<div class="empty-state">👋 لا يوجد أصدقاء</div>';
        } else {
            friendsDiv.innerHTML = '';
            for (let f of allFriends) {
                friendsDiv.innerHTML += `
                    <div class="friend-item" onclick="window.openChat('${f.id}', '${escapeHtml(f.name || f.email)}', '${f.email}')">
                        <div class="friend-avatar ${f.online ? 'online' : ''}">${f.avatar ? '' : '👤'}</div>
                        <div class="chat-info">
                            <div class="chat-name">${escapeHtml(f.name || f.email.split('@')[0])}</div>
                            <div class="chat-message">🌐 ${f.ip || 'غير معروف'}</div>
                        </div>
                    </div>
                `;
            }
        }
    }
    
    let requestsDiv = document.getElementById('friendRequestsList');
    if (requestsDiv && requests.length > 0) {
        requestsDiv.innerHTML = '<h3>📨 طلبات الصداقة</h3>';
        for (let rid of requests) {
            let rDoc = await getDoc(doc(db, "users", rid));
            if (rDoc.exists()) {
                let req = rDoc.data();
                requestsDiv.innerHTML += `
                    <div class="friend-item">
                        <div class="friend-avatar">${req.avatar ? '' : '👤'}</div>
                        <div class="chat-info"><div class="chat-name">${escapeHtml(req.name || req.email)}</div></div>
                        <button class="add-friend-btn" onclick="window.acceptFriend('${rid}')">قبول</button>
                        <button class="reject-btn" onclick="window.rejectFriend('${rid}')">رفض</button>
                    </div>
                `;
            }
        }
    }
}

window.acceptFriend = async function(rid) {
    try {
        await updateDoc(doc(db, "users", currentUser.uid), { friends: arrayUnion(rid), friendRequests: arrayRemove(rid) });
        await updateDoc(doc(db, "users", rid), { friends: arrayUnion(currentUser.uid) });
        showToast('تمت إضافة صديق');
        playSound('notification');
        await loadFriends();
        await loadChats();
        await loadSuggestions();
    } catch(e) { showToast('خطأ: ' + e.message); }
};

window.rejectFriend = async function(rid) {
    try {
        await updateDoc(doc(db, "users", currentUser.uid), { friendRequests: arrayRemove(rid) });
        showToast('تم رفض الطلب');
        await loadFriends();
    } catch(e) { showToast('خطأ: ' + e.message); }
};

// ========== المجموعات ==========
async function loadGroups() {
    let userDoc = await getDoc(doc(db, "users", currentUser.uid));
    let groupIds = userDoc.data()?.groups || [];
    allGroups = [];
    for (let id of groupIds) {
        let gDoc = await getDoc(doc(db, "groups", id));
        if (gDoc.exists()) allGroups.push({ id: id, ...gDoc.data() });
    }
    
    let container = document.getElementById('groupsList');
    if (!container) return;
    if (allGroups.length === 0) {
        container.innerHTML = '<div class="empty-state">👥 لا توجد مجموعات</div>';
        return;
    }
    
    container.innerHTML = '';
    for (let g of allGroups) {
        let isAdmin = g.creator === currentUser.uid;
        container.innerHTML += `
            <div class="group-item" onclick="window.openGroupChat('${g.id}', '${escapeHtml(g.name)}')">
                <div class="chat-avatar">👥</div>
                <div class="chat-info">
                    <div class="chat-name">${escapeHtml(g.name)} ${isAdmin ? '<span class="admin-badge">👑 أدمن</span>' : ''}</div>
                    <div class="chat-message">${g.members?.length || 1} عضو</div>
                </div>
            </div>
        `;
    }
}

window.createGroup = async function() {
    let name = prompt('اسم المجموعة:');
    if (!name) return;
    try {
        let groupRef = await addDoc(collection(db, "groups"), {
            name: name, creator: currentUser.uid, admins: [currentUser.uid], members: [currentUser.uid], createdAt: serverTimestamp()
        });
        await updateDoc(doc(db, "users", currentUser.uid), { groups: arrayUnion(groupRef.id) });
        await loadGroups();
        showToast('تم إنشاء المجموعة');
        playSound('notification');
    } catch(e) { showToast('خطأ: ' + e.message); }
};

// فتح دردشة المجموعة
window.openGroupChat = async function(groupId, groupName) {
    if (unsubscribeMessages) unsubscribeMessages();
    currentGroup = { id: groupId, name: groupName };
    currentChatUser = null;
    
    let mainScreen = document.getElementById('mainScreen');
    let chatScreen = document.getElementById('chatScreen');
    
    if (mainScreen) mainScreen.style.display = 'none';
    if (chatScreen) {
        chatScreen.style.display = 'flex';
        chatScreen.classList.add('open');
    }
    
    let chatName = document.getElementById('chatName');
    let chatStatus = document.getElementById('chatStatus');
    let chatAvatar = document.getElementById('chatAvatar');
    
    if (chatName) chatName.innerText = groupName;
    if (chatStatus) chatStatus.innerHTML = '👥 مجموعة';
    if (chatAvatar) chatAvatar.innerText = '👥';
    
    // تحميل رسائل المجموعة
    let q = query(collection(db, `groups/${groupId}/messages`), orderBy('timestamp'), limit(100));
    
    unsubscribeMessages = onSnapshot(q, (snapshot) => {
        let msgsDiv = document.getElementById('messagesList');
        if (!msgsDiv) return;
        
        msgsDiv.innerHTML = '';
        snapshot.forEach(doc => {
            let msg = doc.data();
            let isSent = msg.senderId === currentUser.uid;
            let time = msg.timestamp ? formatTime(msg.timestamp) : '';
            
            msgsDiv.innerHTML += `
                <div class="message ${isSent ? 'sent' : 'received'}">
                    <div class="message-bubble">
                        ${escapeHtml(msg.text || '')}
                        <div class="message-time">${time}</div>
                    </div>
                </div>
            `;
        });
        
        let container = document.getElementById('messagesContainer');
        if (container) container.scrollTop = container.scrollHeight;
    });
    
    document.getElementById('messageInput').value = '';
    document.getElementById('messageInput').focus();
};

// ========== المحادثات والرسائل ==========
async function loadChats() {
    let container = document.getElementById('chatsList');
    if (!container) return;
    if (allFriends.length === 0) {
        container.innerHTML = '<div class="empty-state">💬 لا توجد محادثات<br>أضف أصدقاء للبدء</div>';
        return;
    }
    
    container.innerHTML = '';
    for (let friend of allFriends) {
        let chatId = getChatId(currentUser.uid, friend.id);
        let lastMsgQuery = query(collection(db, `chats/${chatId}/messages`), orderBy('timestamp', 'desc'), limit(1));
        let lastMsgSnap = await getDocs(lastMsgQuery);
        let lastText = 'ابدأ المحادثة';
        if (!lastMsgSnap.empty) {
            let msg = lastMsgSnap.docs[0].data();
            lastText = (msg.text || 'مرفق').substring(0, 40);
        }
        
        container.innerHTML += `
            <div class="chat-item" onclick="window.openChat('${friend.id}', '${escapeHtml(friend.name || friend.email)}', '${friend.email}')">
                <div class="chat-avatar ${friend.online ? 'online' : ''}">${friend.avatar ? '' : '👤'}</div>
                <div class="chat-info">
                    <div class="chat-name">${escapeHtml(friend.name || friend.email.split('@')[0])}</div>
                    <div class="chat-message">${escapeHtml(lastText)}</div>
                </div>
                <div class="chat-time">${friend.online ? '🟢' : ''}</div>
            </div>
        `;
    }
}

// الدوال الرئيسية للدردشة
window.openChat = async function(userId, userName, userEmail) {
    console.log("openChat called", userId, userName);
    
    if (unsubscribeMessages) unsubscribeMessages();
    currentChatUser = { id: userId, name: userName, email: userEmail };
    currentGroup = null;
    
    let mainScreen = document.getElementById('mainScreen');
    let chatScreen = document.getElementById('chatScreen');
    
    if (mainScreen) mainScreen.style.display = 'none';
    if (chatScreen) {
        chatScreen.style.display = 'flex';
        chatScreen.classList.add('open');
    }
    
    let chatName = document.getElementById('chatName');
    let chatStatus = document.getElementById('chatStatus');
    
    if (chatName) chatName.innerText = userName;
    if (chatStatus) chatStatus.innerHTML = '🟢 متصل';
    
    let chatId = getChatId(currentUser.uid, userId);
    let q = query(collection(db, `chats/${chatId}/messages`), orderBy('timestamp'), limit(100));
    
    unsubscribeMessages = onSnapshot(q, (snapshot) => {
        let msgsDiv = document.getElementById('messagesList');
        if (!msgsDiv) return;
        
        msgsDiv.innerHTML = '';
        snapshot.forEach(doc => {
            let msg = doc.data();
            let isSent = msg.senderId === currentUser.uid;
            let time = msg.timestamp ? formatTime(msg.timestamp) : '';
            
            msgsDiv.innerHTML += `
                <div class="message ${isSent ? 'sent' : 'received'}">
                    <div class="message-bubble">
                        ${escapeHtml(msg.text || '')}
                        <div class="message-time">${time}</div>
                    </div>
                </div>
            `;
        });
        
        let container = document.getElementById('messagesContainer');
        if (container) container.scrollTop = container.scrollHeight;
    });
    
    document.getElementById('messageInput').value = '';
    document.getElementById('messageInput').focus();
};

window.sendMessage = async function() {
    let text = document.getElementById('messageInput').value;
    if (!text.trim()) return;
    
    // إذا كان في مجموعة
    if (currentGroup) {
        let groupRef = doc(db, "groups", currentGroup.id);
        if (!(await getDoc(groupRef)).exists()) {
            await setDoc(groupRef, { name: currentGroup.name, members: [currentUser.uid], createdAt: serverTimestamp() });
        }
        await addDoc(collection(db, `groups/${currentGroup.id}/messages`), {
            text: text.trim(), senderId: currentUser.uid, timestamp: serverTimestamp()
        });
        document.getElementById('messageInput').value = '';
        playSound('message');
        return;
    }
    
    // إذا كان في محادثة فردية
    if (!currentChatUser) { showToast('افتح محادثة أولاً'); return; }
    
    let chatId = getChatId(currentUser.uid, currentChatUser.id);
    let chatRef = doc(db, "chats", chatId);
    
    if (!(await getDoc(chatRef)).exists()) {
        await setDoc(chatRef, { participants: [currentUser.uid, currentChatUser.id], createdAt: serverTimestamp() });
    }
    
    await addDoc(collection(db, `chats/${chatId}/messages`), {
        text: text.trim(), senderId: currentUser.uid, timestamp: serverTimestamp()
    });
    
    document.getElementById('messageInput').value = '';
    playSound('message');
};

window.closeChat = function() {
    if (unsubscribeMessages) unsubscribeMessages();
    
    let chatScreen = document.getElementById('chatScreen');
    let mainScreen = document.getElementById('mainScreen');
    
    if (chatScreen) {
        chatScreen.classList.remove('open');
        chatScreen.style.display = 'none';
    }
    if (mainScreen) mainScreen.style.display = 'flex';
    
    currentChatUser = null;
    currentGroup = null;
    loadChats();
};

// ========== المكالمات (المصاححة) ==========
window.startAudioCall = function() {
    if (!currentChatUser && !currentGroup) { 
        showToast('افتح محادثة أولاً'); 
        return; 
    }
    
    let targetName = currentChatUser ? currentChatUser.name : (currentGroup ? currentGroup.name : 'المستخدم');
    let callModal = document.getElementById('callModal');
    let callName = document.getElementById('callName');
    let callStatus = document.getElementById('callStatus');
    
    if (callName) callName.innerText = targetName;
    if (callStatus) callStatus.innerText = '🔴 جاري الاتصال...';
    if (callModal) callModal.style.display = 'flex';
    
    showToast(`📞 جاري الاتصال بـ ${targetName}...`);
    playSound('call');
    
    // محاكاة الرد بعد 3 ثواني
    setTimeout(() => {
        if (callStatus) callStatus.innerText = '📞 جاري الرد...';
        setTimeout(() => {
            if (callStatus) callStatus.innerText = '💬 المتحدث على الخط';
            showToast(`متصل الآن مع ${targetName}`);
        }, 2000);
    }, 3000);
    
    // إنهاء المكالمة تلقائياً بعد 30 ثانية
    setTimeout(() => {
        if (callModal && callModal.style.display === 'flex') {
            window.endCall();
        }
    }, 30000);
};

window.startVideoCall = function() {
    if (!currentChatUser && !currentGroup) { 
        showToast('افتح محادثة أولاً'); 
        return; 
    }
    
    let targetName = currentChatUser ? currentChatUser.name : (currentGroup ? currentGroup.name : 'المستخدم');
    let callModal = document.getElementById('callModal');
    let callName = document.getElementById('callName');
    let callStatus = document.getElementById('callStatus');
    let callAvatar = document.getElementById('callAvatar');
    
    if (callName) callName.innerText = targetName;
    if (callStatus) callStatus.innerText = '📹 جاري الاتصال بالفيديو...';
    if (callAvatar) callAvatar.innerText = '📹';
    if (callModal) callModal.style.display = 'flex';
    
    showToast(`📹 مكالمة فيديو مع ${targetName}...`);
    
    setTimeout(() => {
        if (callStatus) callStatus.innerText = '📹 جاري الرد...';
        setTimeout(() => {
            if (callStatus) callStatus.innerText = '🎥 الفيديو متصل';
            showToast(`مكالمة فيديو مع ${targetName} جارية`);
        }, 2000);
    }, 3000);
    
    setTimeout(() => window.endCall(), 30000);
};

window.endCall = function() {
    let callModal = document.getElementById('callModal');
    if (callModal) callModal.style.display = 'none';
    showToast('انتهت المكالمة');
};

// ========== رفع الصور والبروفايل ==========
window.uploadProfilePhoto = function() {
    let input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async function(e) {
        let file = e.target.files[0];
        if (!file) return;
        showToast('جاري رفع الصورة...');
        try {
            let storageRef = ref(storage, `avatars/${currentUser.uid}`);
            await uploadBytes(storageRef, file);
            let url = await getDownloadURL(storageRef);
            await updateDoc(doc(db, "users", currentUser.uid), { avatar: url });
            
            let sidebarImg = document.getElementById('sidebarAvatarImg');
            let profileImg = document.getElementById('profileAvatarImg');
            if (sidebarImg) sidebarImg.src = url;
            if (profileImg) profileImg.src = url;
            
            showToast('تم تحديث الصورة');
        } catch(e) { showToast('فشل رفع الصورة: ' + e.message); }
    };
    input.click();
};

window.uploadPhoto = function() {
    let input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async function(e) {
        let file = e.target.files[0];
        if (!file || (!currentChatUser && !currentGroup)) { showToast('افتح محادثة أولاً'); return; }
        showToast('جاري رفع الصورة...');
        let reader = new FileReader();
        reader.onloadend = async function() {
            if (currentChatUser) {
                let chatId = getChatId(currentUser.uid, currentChatUser.id);
                await addDoc(collection(db, `chats/${chatId}/messages`), {
                    text: reader.result, senderId: currentUser.uid, timestamp: serverTimestamp(), isImage: true
                });
            } else if (currentGroup) {
                await addDoc(collection(db, `groups/${currentGroup.id}/messages`), {
                    text: reader.result, senderId: currentUser.uid, timestamp: serverTimestamp(), isImage: true
                });
            }
            showToast('تم رفع الصورة');
        };
        reader.readAsDataURL(file);
    };
    input.click();
};

window.uploadFile = function() {
    let input = document.createElement('input');
    input.type = 'file';
    input.onchange = async function(e) {
        let file = e.target.files[0];
        if (!file || (!currentChatUser && !currentGroup)) { showToast('افتح محادثة أولاً'); return; }
        showToast('جاري رفع الملف...');
        if (currentChatUser) {
            let chatId = getChatId(currentUser.uid, currentChatUser.id);
            await addDoc(collection(db, `chats/${chatId}/messages`), {
                text: `📎 ${file.name}`, senderId: currentUser.uid, timestamp: serverTimestamp()
            });
        } else if (currentGroup) {
            await addDoc(collection(db, `groups/${currentGroup.id}/messages`), {
                text: `📎 ${file.name}`, senderId: currentUser.uid, timestamp: serverTimestamp()
            });
        }
        showToast('تم رفع الملف');
    };
    input.click();
};

window.sendLocation = function() {
    if (!currentChatUser && !currentGroup) { showToast('افتح محادثة أولاً'); return; }
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(async function(pos) {
            let url = `https://maps.google.com/?q=${pos.coords.latitude},${pos.coords.longitude}`;
            if (currentChatUser) {
                let chatId = getChatId(currentUser.uid, currentChatUser.id);
                await addDoc(collection(db, `chats/${chatId}/messages`), {
                    text: `📍 موقع: ${url}`, senderId: currentUser.uid, timestamp: serverTimestamp()
                });
            } else if (currentGroup) {
                await addDoc(collection(db, `groups/${currentGroup.id}/messages`), {
                    text: `📍 موقع: ${url}`, senderId: currentUser.uid, timestamp: serverTimestamp()
                });
            }
            showToast('تم إرسال الموقع');
        });
    } else { showToast('الموقع غير متاح'); }
};

window.uploadVideo = function() { showToast('🎥 رفع فيديو (قريباً)'); };

// ========== AI Gemini ==========
window.askGemini = async function() {
    let input = document.getElementById('geminiInput');
    let question = input.value.trim();
    if (!question) return;
    
    let messagesDiv = document.getElementById('geminiMessagesArea');
    messagesDiv.innerHTML += `<div class="gemini-message user">${escapeHtml(question)}</div>`;
    input.value = '';
    messagesDiv.innerHTML += `<div class="gemini-message bot"><span>✨ جاري التفكير...</span></div>`;
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
    
    try {
        let res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': 'Bearer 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',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: 'google/gemini-2.0-flash-001',
                messages: [{ role: 'user', content: question }],
                temperature: 0.7
            })
        });
        
        let data = await res.json();
        let reply = data.choices?.[0]?.message?.content || 'عذراً، لم أستطع الرد';
        messagesDiv.innerHTML = messagesDiv.innerHTML.replace('<span>✨ جاري التفكير...</span>', escapeHtml(reply));
        messagesDiv.scrollTop = messagesDiv.scrollHeight;
    } catch(e) {
        messagesDiv.innerHTML = messagesDiv.innerHTML.replace('<span>✨ جاري التفكير...</span>', '⚠️ خطأ في الاتصال');
    }
};

// ========== بروفايل ==========
window.openProfileModal = async function() {
    document.getElementById('profileName').innerText = currentUser.displayName || currentUser.email;
    document.getElementById('profileEmail').innerText = currentUser.email;
    let ip = await getUserIP();
    document.getElementById('profileIp').innerHTML = `🌐 IP: ${ip}`;
    document.getElementById('friendsCount').innerText = allFriends.length;
    document.getElementById('groupsCount').innerText = allGroups.length;
    document.getElementById('profileModal').style.display = 'flex';
};

window.closeProfileModal = function() {
    document.getElementById('profileModal').style.display = 'none';
};

// ========== الإعدادات والثيمات ==========
window.toggleDarkMode = function() {
    let isDark = document.getElementById('darkModeToggle').checked;
    if (isDark) {
        document.body.classList.add('dark-mode');
    } else {
        document.body.classList.remove('dark-mode');
    }
    localStorage.setItem('darkMode', isDark);
};

document.querySelectorAll('.theme-color').forEach(color => {
    color.addEventListener('click', function() {
        let theme = this.getAttribute('data-theme');
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('theme', theme);
        showToast(`تم تغيير الثيم`);
    });
});

window.clearAllData = function() {
    if (confirm('مسح كل البيانات؟')) {
        localStorage.clear();
        indexedDB.deleteDatabase('firebaseLocalStorageDb');
        showToast('تم مسح البيانات');
        setTimeout(() => location.reload(), 1000);
    }
};

// ========== واجهات ==========
window.toggleSidebar = function() {
    document.getElementById('sidebar').classList.toggle('open');
};

window.openGlobalSearch = function() {
    let searchInput = document.getElementById('globalSearch');
    if (searchInput) {
        searchInput.focus();
        document.getElementById('globalSearchResults').classList.add('show');
    }
};

window.openNotifications = function() {
    showToast('🔔 لا توجد إشعارات جديدة');
};

window.toggleChatEmoji = function() {
    let picker = document.getElementById('chatEmojiPicker');
    if (picker.style.display === 'none') {
        picker.style.display = 'grid';
        let emojis = ['😀','😃','😄','😁','😅','😂','🤣','😊','😍','🥰','😎','🤔','😭','😡','❤️','👍','🎉','🔥'];
        picker.innerHTML = emojis.map(e => `<div class="emoji" onclick="document.getElementById('messageInput').value += '${e}'; document.getElementById('chatEmojiPicker').style.display='none'">${e}</div>`).join('');
    } else {
        picker.style.display = 'none';
    }
};

window.openAttachMenu = function() {
    let menu = document.getElementById('attachMenu');
    menu.style.display = menu.style.display === 'none' ? 'flex' : 'none';
};

window.openUserInfo = function() {
    if (currentChatUser) {
        showToast(`ℹ️ ${currentChatUser.name}\n📧 ${currentChatUser.email}`);
    } else if (currentGroup) {
        showToast(`👥 ${currentGroup.name}\n💬 مجموعة محادثة`);
    }
};

window.openChatInfo = function() {
    if (currentChatUser) {
        showToast(`💬 محادثة مع ${currentChatUser.name}`);
    } else if (currentGroup) {
        showToast(`👥 مجموعة ${currentGroup.name}`);
    }
};

// ========== تنقل بين الشاشات ==========
document.querySelectorAll('.menu-item[data-view]').forEach(item => {
    item.addEventListener('click', () => {
        let view = item.getAttribute('data-view');
        document.querySelectorAll('.menu-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        document.querySelectorAll('.view-content').forEach(v => v.classList.remove('active'));
        document.getElementById(`${view}View`).classList.add('active');
        document.getElementById('headerTitle').innerText = item.innerText.trim();
        if (window.innerWidth < 768) document.getElementById('sidebar').classList.remove('open');
    });
});

document.querySelectorAll('.login-tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.login-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        let tabName = tab.getAttribute('data-tab');
        document.getElementById('loginForm').classList.toggle('active', tabName === 'login');
        document.getElementById('signupForm').classList.toggle('active', tabName !== 'login');
    });
});

document.getElementById('searchFriends')?.addEventListener('input', function() {
    let term = this.value.toLowerCase();
    let items = document.querySelectorAll('#friendsList .friend-item');
    items.forEach(item => {
        let name = item.querySelector('.chat-name')?.innerText.toLowerCase();
        item.style.display = name?.includes(term) ? 'flex' : 'none';
    });
});

// ========== تسجيل الخروج ==========
window.logout = async function() {
    if (unsubscribeMessages) unsubscribeMessages();
    await updateUserStatus(false);
    await signOut(auth);
    document.getElementById('loginScreen').style.display = 'flex';
    document.getElementById('mainScreen').style.display = 'none';
    document.getElementById('chatScreen').classList.remove('open');
    showToast('تم تسجيل الخروج');
};

// ========== تحميل الإعدادات المحفوظة ==========
let savedTheme = localStorage.getItem('theme');
let savedDarkMode = localStorage.getItem('darkMode');
if (savedTheme) document.documentElement.setAttribute('data-theme', savedTheme);
if (savedDarkMode === 'true') {
    document.body.classList.add('dark-mode');
    let darkToggle = document.getElementById('darkModeToggle');
    if (darkToggle) darkToggle.checked = true;
}

// ========== مراقبة حالة الدخول ==========
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        await updateUserStatus(true);
        afterLogin();
    } else {
        document.getElementById('loginScreen').style.display = 'flex';
        if (document.getElementById('mainScreen')) document.getElementById('mainScreen').style.display = 'none';
    }
});

window.addEventListener("beforeunload", () => {
    if (currentUser) updateUserStatus(false);
});

setTimeout(() => {
    let splash = document.getElementById('splashScreen');
    if (splash) splash.style.display = 'none';
}, 1500);
// ========== الإضافات الجديدة لنظام الـ GIF ==========
window.openGifPicker = function() {
    const picker = document.getElementById('gifPickerPanel');
    if (picker.style.display === 'none') {
        picker.style.display = 'grid';
        // استخدام GIPHY API (بدون مفتاح للعرض المبدئي)
        picker.innerHTML = '<div class="gif-loading">جاري تحميل GIFs...</div>';
        
        fetch('https://api.giphy.com/v1/gifs/trending?api_key=YOUR_API_KEY&limit=12')
            .then(res => res.json())
            .then(data => {
                if (data.data && data.data.length) {
                    picker.innerHTML = data.data.map(gif => 
                        `<img src="${gif.images.fixed_height_small.url}" class="gif-item" onclick="window.sendGif('${gif.images.fixed_height.url}')">`
                    ).join('');
                } else {
                    picker.innerHTML = '<div class="gif-loading">فشل تحميل GIFs</div>';
                }
            })
            .catch(() => {
                picker.innerHTML = '<div class="gif-loading">فشل تحميل GIFs</div>';
            });
    } else {
        picker.style.display = 'none';
    }
};

window.sendGif = async function(gifUrl) {
    if (!currentChatUser && !currentGroup) { showToast('افتح محادثة أولاً'); return; }
    
    if (currentChatUser) {
        let chatId = getChatId(currentUser.uid, currentChatUser.id);
        await addDoc(collection(db, `chats/${chatId}/messages`), {
            text: gifUrl,
            senderId: currentUser.uid,
            timestamp: serverTimestamp(),
            isGif: true
        });
    } else if (currentGroup) {
        await addDoc(collection(db, `groups/${currentGroup.id}/messages`), {
            text: gifUrl,
            senderId: currentUser.uid,
            timestamp: serverTimestamp(),
            isGif: true
        });
    }
    document.getElementById('gifPickerPanel').style.display = 'none';
    showToast('تم إرسال GIF');
};

// ========== نظام الـ GIF في شاشة الهدايا ==========
window.sendGift = async function(giftEmoji) {
    if (!currentChatUser && !currentGroup) { showToast('افتح محادثة أولاً'); return; }
    
    if (currentChatUser) {
        let chatId = getChatId(currentUser.uid, currentChatUser.id);
        await addDoc(collection(db, `chats/${chatId}/messages`), {
            text: `🎁 أرسل هدية ${giftEmoji}`,
            senderId: currentUser.uid,
            timestamp: serverTimestamp()
        });
    } else if (currentGroup) {
        await addDoc(collection(db, `groups/${currentGroup.id}/messages`), {
            text: `🎁 أرسل هدية ${giftEmoji}`,
            senderId: currentUser.uid,
            timestamp: serverTimestamp()
        });
    }
    showToast(`تم إرسال الهدية ${giftEmoji}`);
};

// ========== نظام الريأكشن على الرسائل ==========
let currentReactionMessage = null;

function showReactionModal(event, messageId, messageText) {
    event.stopPropagation();
    currentReactionMessage = messageId;
    const modal = document.getElementById('reactionModal');
    const rect = event.target.closest('.message-bubble').getBoundingClientRect();
    
    modal.style.display = 'flex';
    modal.style.top = (rect.top - 50) + 'px';
    modal.style.left = (rect.left + rect.width / 2 - 100) + 'px';
    
    // إخفاء المودال بعد اختيار الريأكشن
    setTimeout(() => {
        document.addEventListener('click', function hideReaction(e) {
            if (!modal.contains(e.target)) {
                modal.style.display = 'none';
                document.removeEventListener('click', hideReaction);
            }
        });
    }, 100);
}

document.querySelectorAll('.reaction-emoji').forEach(emoji => {
    emoji.addEventListener('click', async function() {
        const reaction = this.getAttribute('data-reaction');
        if (currentReactionMessage) {
            if (currentChatUser) {
                let chatId = getChatId(currentUser.uid, currentChatUser.id);
                const msgRef = doc(db, `chats/${chatId}/messages`, currentReactionMessage);
                const msgDoc = await getDoc(msgRef);
                const reactions = msgDoc.data()?.reactions || [];
                if (!reactions.includes(reaction)) {
                    await updateDoc(msgRef, { reactions: arrayUnion(reaction) });
                }
            } else if (currentGroup) {
                const msgRef = doc(db, `groups/${currentGroup.id}/messages`, currentReactionMessage);
                const msgDoc = await getDoc(msgRef);
                const reactions = msgDoc.data()?.reactions || [];
                if (!reactions.includes(reaction)) {
                    await updateDoc(msgRef, { reactions: arrayUnion(reaction) });
                }
            }
            document.getElementById('reactionModal').style.display = 'none';
            showToast(`تم إضافة ${reaction}`);
        }
    });
});

// تعديل دالة عرض الرسائل في openChat و openGroupChat لإضافة الريأكشن
// (أضف هذا داخل onSnapshot في الرسائل)
// reactionsHtml = msg.reactions && msg.reactions.length ? `<div class="message-reactions">${msg.reactions.map(r => `<span class="message-reaction">${r}</span>`).join('')}</div>` : '';

// ========== المكالمات الحقيقية (WebRTC) ==========
let peerConnectionReal = null;
let localStreamReal = null;
let isCallActive = false;

const iceServers = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ]
};

window.startRealAudioCall = async function() {
    if (!currentChatUser) { showToast('افتح محادثة أولاً'); return; }
    
    try {
        localStreamReal = await navigator.mediaDevices.getUserMedia({ audio: true });
        peerConnectionReal = new RTCPeerConnection(iceServers);
        
        localStreamReal.getTracks().forEach(track => {
            peerConnectionReal.addTrack(track, localStreamReal);
        });
        
        const offer = await peerConnectionReal.createOffer();
        await peerConnectionReal.setLocalDescription(offer);
        
        // حفظ الـ offer في Firebase
        const callRef = doc(collection(db, "calls"));
        await setDoc(callRef, {
            from: currentUser.uid,
            to: currentChatUser.id,
            offer: offer,
            type: 'audio',
            status: 'calling',
            createdAt: serverTimestamp()
        });
        
        showToast(`📞 جاري الاتصال بـ ${currentChatUser.name}...`);
        document.getElementById('callModal').style.display = 'flex';
        document.getElementById('callName').innerText = currentChatUser.name;
        document.getElementById('callStatus').innerText = '🔴 جاري الاتصال...';
        
        // الاستماع للـ answer
        onSnapshot(doc(db, "calls", callRef.id), async (docSnap) => {
            const data = docSnap.data();
            if (data && data.answer && data.status === 'connected') {
                await peerConnectionReal.setRemoteDescription(new RTCSessionDescription(data.answer));
                document.getElementById('callStatus').innerText = '💬 متصل';
                isCallActive = true;
            }
        });
        
        peerConnectionReal.ontrack = (event) => {
            const audio = new Audio();
            audio.srcObject = event.streams[0];
            audio.play();
        };
        
        setTimeout(() => {
            if (!isCallActive) window.endRealCall();
        }, 30000);
        
    } catch(e) {
        showToast('فشل الاتصال: ' + e.message);
        window.endRealCall();
    }
};

window.startRealVideoCall = async function() {
    if (!currentChatUser) { showToast('افتح محادثة أولاً'); return; }
    
    try {
        localStreamReal = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        peerConnectionReal = new RTCPeerConnection(iceServers);
        
        localStreamReal.getTracks().forEach(track => {
            peerConnectionReal.addTrack(track, localStreamReal);
        });
        
        // عرض الفيديو المحلي
        const videoContainer = document.getElementById('videoCallContainer');
        const localVideo = document.getElementById('localVideo');
        videoContainer.style.display = 'flex';
        localVideo.srcObject = localStreamReal;
        
        const offer = await peerConnectionReal.createOffer();
        await peerConnectionReal.setLocalDescription(offer);
        
        const callRef = doc(collection(db, "calls"));
        await setDoc(callRef, {
            from: currentUser.uid,
            to: currentChatUser.id,
            offer: offer,
            type: 'video',
            status: 'calling',
            createdAt: serverTimestamp()
        });
        
        showToast(`📹 مكالمة فيديو مع ${currentChatUser.name}...`);
        
        onSnapshot(doc(db, "calls", callRef.id), async (docSnap) => {
            const data = docSnap.data();
            if (data && data.answer && data.status === 'connected') {
                await peerConnectionReal.setRemoteDescription(new RTCSessionDescription(data.answer));
            }
        });
        
        peerConnectionReal.ontrack = (event) => {
            const remoteVideo = document.getElementById('remoteVideo');
            remoteVideo.srcObject = event.streams[0];
        };
        
    } catch(e) {
        showToast('فشل الاتصال: ' + e.message);
        window.endVideoCall();
    }
};

window.endRealCall = function() {
    if (localStreamReal) localStreamReal.getTracks().forEach(t => t.stop());
    if (peerConnectionReal) peerConnectionReal.close();
    peerConnectionReal = null;
    localStreamReal = null;
    isCallActive = false;
    document.getElementById('callModal').style.display = 'none';
    showToast('انتهت المكالمة');
};

window.endVideoCall = function() {
    if (localStreamReal) localStreamReal.getTracks().forEach(t => t.stop());
    if (peerConnectionReal) peerConnectionReal.close();
    peerConnectionReal = null;
    localStreamReal = null;
    document.getElementById('videoCallContainer').style.display = 'none';
    showToast('انتهت مكالمة الفيديو');
};

window.toggleMute = function() {
    if (localStreamReal) {
        const audioTrack = localStreamReal.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !audioTrack.enabled;
            showToast(audioTrack.enabled ? '🎤 تم إلغاء الكتم' : '🔇 تم الكتم');
        }
    }
};

window.toggleVideo = function() {
    if (localStreamReal) {
        const videoTrack = localStreamReal.getVideoTracks()[0];
        if (videoTrack) {
            videoTrack.enabled = !videoTrack.enabled;
            showToast(videoTrack.enabled ? '📹 تشغيل الفيديو' : '📹 إيقاف الفيديو');
        }
    }
};

// ========== إدارة المجموعات (إضافة/إزالة أعضاء) ==========
window.openGroupManage = function() {
    if (!currentGroup) return;
    document.getElementById('groupManageModal').style.display = 'flex';
    document.getElementById('groupPublicToggle').checked = currentGroup.isPublic || false;
    document.getElementById('groupLockedToggle').checked = currentGroup.isLocked || false;
    document.getElementById('groupApprovalToggle').checked = currentGroup.needApproval || false;
    loadGroupMembers();
};

window.closeGroupManage = function() {
    document.getElementById('groupManageModal').style.display = 'none';
};

async function loadGroupMembers() {
    const membersDiv = document.getElementById('groupMembersList');
    if (!membersDiv || !currentGroup) return;
    
    membersDiv.innerHTML = '';
    for (let memberId of (currentGroup.members || [])) {
        const userDoc = await getDoc(doc(db, "users", memberId));
        if (userDoc.exists()) {
            const user = userDoc.data();
            const isAdmin = currentGroup.admins?.includes(memberId);
            membersDiv.innerHTML += `
                <div class="group-member-item">
                    <span>${escapeHtml(user.name || user.email)} ${isAdmin ? '👑' : ''}</span>
                    ${currentGroup.creator === currentUser.uid && !isAdmin ? `<button class="remove-member-btn" onclick="window.removeFromGroup('${memberId}')">إزالة</button>` : ''}
                </div>
            `;
        }
    }
}

window.removeFromGroup = async function(memberId) {
    if (!currentGroup || currentGroup.creator !== currentUser.uid) {
        showToast('أنت لست مدير المجموعة');
        return;
    }
    await updateDoc(doc(db, "groups", currentGroup.id), {
        members: arrayRemove(memberId)
    });
    if (currentGroup.admins?.includes(memberId)) {
        await updateDoc(doc(db, "groups", currentGroup.id), {
            admins: arrayRemove(memberId)
        });
    }
    await loadGroupMembers();
    showToast('تم إزالة العضو');
};

// البحث عن مستخدمين لإضافتهم للمجموعة
document.getElementById('groupAddMemberSearch')?.addEventListener('input', async function() {
    const term = this.value.toLowerCase();
    const resultsDiv = document.getElementById('groupSearchResults');
    if (!term) { resultsDiv.innerHTML = ''; return; }
    
    const q = query(collection(db, "users"), where("email", "!=", currentUser.email));
    const snap = await getDocs(q);
    const currentMembers = currentGroup?.members || [];
    
    let html = '';
    snap.forEach(doc => {
        const user = doc.data();
        if ((user.name?.toLowerCase().includes(term) || user.email.toLowerCase().includes(term)) && !currentMembers.includes(doc.id)) {
            html += `<div class="search-result-item" onclick="window.addToGroup('${doc.id}')">➕ ${escapeHtml(user.name || user.email)}</div>`;
        }
    });
    resultsDiv.innerHTML = html || '<div>لا يوجد نتائج</div>';
});

window.addToGroup = async function(userId) {
    if (!currentGroup || currentGroup.creator !== currentUser.uid) {
        showToast('أنت لست مدير المجموعة');
        return;
    }
    await updateDoc(doc(db, "groups", currentGroup.id), {
        members: arrayUnion(userId)
    });
    await loadGroupMembers();
    showToast('تم إضافة العضو');
};

