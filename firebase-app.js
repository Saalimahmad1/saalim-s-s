import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged, sendEmailVerification, updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore, collection, doc, setDoc, getDoc, addDoc, updateDoc,
  deleteDoc, query, where, orderBy, limit, onSnapshot, serverTimestamp,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import {
  getStorage, ref, uploadBytes, getDownloadURL, deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-storage.js";
import { firebaseConfig } from "./firebase-config.js";

// SAALIM S — Firebase client code. Never put Admin SDK credentials here.
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const currentUser = () => auth.currentUser;

const el = id => document.getElementById(id);
const setStatus = (message, bad = false) => {
  const n = el("fbAuthStatus");
  if (n) {
    n.textContent = message;
    n.style.color = bad ? "#b42318" : "#1877f2";
  }
};

let stopPublicFeed = null;
let stopMine = null;
let feedStops = [];

function stopFeedListeners() {
  for (const stop of feedStops) {
    try { stop(); } catch (e) { console.warn("Listener cleanup:", e); }
  }
  feedStops = [];
}

// ACCOUNT
export async function register(email, password, displayName) {
  const name = String(displayName || "").trim();
  if (!name || String(password || "").length < 10) {
    throw new Error("Maqaa galchi; password yoo xiqqaate qubee 10 haa qabaatu.");
  }
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await updateProfile(credential.user, { displayName: name });
  await setDoc(doc(db, "users", credential.user.uid), {
    uid: credential.user.uid, displayName: name, bio: "", photoURL: "",
    profileVisibility: "private", createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  await sendEmailVerification(credential.user);
  return credential.user;
}

export async function login(email, password) {
  return (await signInWithEmailAndPassword(auth, email.trim(), password)).user;
}
export async function logout() { await signOut(auth); }

export async function updateMyProfile(fields) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  await updateDoc(doc(db, "users", u.uid), {
    displayName: String(fields.displayName || "").trim().slice(0, 60),
    bio: String(fields.bio || "").slice(0, 300),
    profileVisibility: ["private", "friends", "public"].includes(fields.profileVisibility)
      ? fields.profileVisibility : "private",
    updatedAt: serverTimestamp()
  });
}

// MEDIA AND POSTS
export async function uploadMyMedia(file, folder = "post-media") {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  if (!file) throw new Error("Faayila filadhu.");
  const ok = file.type.startsWith("image/") || file.type.startsWith("video/");
  if (!ok) throw new Error("Suuraa ykn viidiyoo qofa.");
  const max = file.type.startsWith("image/") ? 8 : 30;
  if (file.size > max * 1024 * 1024) throw new Error(`Faayilli ${max} MB caaluu hin qabu.`);
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${folder}/${u.uid}/${Date.now()}-${safe}`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return { url: await getDownloadURL(storageRef), path, type: file.type, size: file.size };
}

export async function createPost({ text = "", file = null, visibility = "private" }) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  text = String(text).trim();
  if (!text && !file) throw new Error("Barreeffama ykn suuraa/viidiyoo galchi.");
  let media = { url: "", path: "", type: "" };
  if (file) media = await uploadMyMedia(file);
  return addDoc(collection(db, "posts"), {
    uid: u.uid, displayName: u.displayName || "SAALIM S user",
    text: text.slice(0, 5000), mediaUrl: media.url, mediaPath: media.path,
    mediaType: media.type,
    visibility: ["private", "friends", "public"].includes(visibility) ? visibility : "private",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  });
}

export function listenPublicFeed(onData, onError) {
  if (stopPublicFeed) stopPublicFeed();
  const q = query(collection(db, "posts"), where("visibility", "==", "public"),
    orderBy("createdAt", "desc"), limit(40));
  stopPublicFeed = onSnapshot(q,
    s => onData(s.docs.map(d => ({ id: d.id, ...d.data() }))), onError);
  return () => {
    if (stopPublicFeed) { stopPublicFeed(); stopPublicFeed = null; }
  };
}

export async function listenMyPosts(onData, onError) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  return onSnapshot(query(collection(db, "posts"), where("uid", "==", u.uid),
    orderBy("createdAt", "desc"), limit(40)),
    s => onData(s.docs.map(d => ({ id: d.id, ...d.data() }))), onError);
}

export async function deleteMyPost(postId) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  const postRef = doc(db, "posts", postId);
  const snap = await getDoc(postRef);
  if (!snap.exists() || snap.data().uid !== u.uid) {
    throw new Error("Post kana haquu hin dandeessu.");
  }
  const data = snap.data();
  await deleteDoc(postRef);
  if (data.mediaPath) {
    try { await deleteObject(ref(storage, data.mediaPath)); }
    catch (e) { console.warn("Media cleanup failed:", e); }
  }
}

// REACTIONS: each signed-in user has one reaction per post.
// Clicking the same reaction again removes it.
export async function setReaction(postId, reaction) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  if (!["like", "love", "care", "sad"].includes(reaction)) {
    throw new Error("Reaction sirrii miti.");
  }
  const reactionRef = doc(db, "posts", postId, "likes", u.uid);
  await runTransaction(db, async tx => {
    const snap = await tx.get(reactionRef);
    if (snap.exists() && snap.data().reaction === reaction) {
      tx.delete(reactionRef);
    } else {
      tx.set(reactionRef, {
        uid: u.uid, reaction, createdAt: serverTimestamp()
      });
    }
  });
}

// Compatibility with older code that may call toggleLike(postId).
export async function toggleLike(postId) {
  return setReaction(postId, "like");
}

export async function addComment(postId, text) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  text = String(text).trim();
  if (!text || text.length > 1500) {
    throw new Error("Comment gabaabaa galchi (1–1500).");
  }
  return addDoc(collection(db, "posts", postId, "comments"), {
    uid: u.uid, displayName: u.displayName || "User",
    text, createdAt: serverTimestamp()
  });
}

export async function addReply(postId, commentId, text) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  text = String(text).trim();
  if (!text || text.length > 1000) {
    throw new Error("Deebii gabaabaa galchi (1–1000).");
  }
  return addDoc(collection(db, "posts", postId, "comments", commentId, "replies"), {
    uid: u.uid, displayName: u.displayName || "User",
    text, createdAt: serverTimestamp()
  });
}

// FRIENDS AND CHAT
export async function sendFriendRequest(toUid) {
  const u = currentUser();
  if (!u || !toUid || toUid === u.uid) throw new Error("Namicha sirrii filadhu.");
  const block = await getDoc(doc(db, "users", toUid, "blocks", u.uid));
  if (block.exists()) throw new Error("Request kana erguun hin danda’amu.");
  return addDoc(collection(db, "friendRequests"), {
    fromUid: u.uid, toUid, status: "pending", createdAt: serverTimestamp()
  });
}

export async function respondFriendRequest(requestId, accept) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  const requestRef = doc(db, "friendRequests", requestId);
  await runTransaction(db, async tx => {
    const snap = await tx.get(requestRef);
    if (!snap.exists() || snap.data().toUid !== u.uid || snap.data().status !== "pending") {
      throw new Error("Request kana deebisuu hin dandeessu.");
    }
    const data = snap.data();
    tx.update(requestRef, {
      status: accept ? "accepted" : "rejected", respondedAt: serverTimestamp()
    });
    if (accept) {
      tx.set(doc(db, "friendships", data.fromUid, "users", data.toUid), {
        uid: data.toUid, requestId, createdAt: serverTimestamp()
      });
      tx.set(doc(db, "friendships", data.toUid, "users", data.fromUid), {
        uid: data.fromUid, requestId, createdAt: serverTimestamp()
      });
    }
  });
}

export async function createChat(otherUid) {
  const u = currentUser();
  if (!u || !otherUid || u.uid === otherUid) throw new Error("Nama namaa filadhu.");
  const [a, b] = [u.uid, otherUid].sort();
  const [ab, ba] = await Promise.all([
    getDoc(doc(db, "friendships", a, "users", b)),
    getDoc(doc(db, "friendships", b, "users", a))
  ]);
  if (!ab.exists() || !ba.exists()) {
    throw new Error("Chat jalqabuuf dura hiriyyaa mirkanaa’e ta’uu qabu.");
  }
  const chatId = [a, b].join("_");
  await setDoc(doc(db, "chats", chatId), {
    participantUids: [a, b], createdAt: serverTimestamp()
  }, { merge: true });
  return chatId;
}

export async function sendMessage(chatId, text) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  text = String(text).trim();
  if (!text || text.length > 3000) throw new Error("Ergaa gabaabaa galchi.");
  const chatSnap = await getDoc(doc(db, "chats", chatId));
  if (!chatSnap.exists() || !chatSnap.data().participantUids.includes(u.uid)) {
    throw new Error("Chat kana hin argattu.");
  }
  return addDoc(collection(db, "chats", chatId, "messages"), {
    senderUid: u.uid, text, createdAt: serverTimestamp()
  });
}

export function listenMessages(chatId, onData, onError) {
  const u = currentUser();
  if (!u) throw new Error("Dura seeni.");
  return onSnapshot(query(collection(db, "chats", chatId, "messages"),
    orderBy("createdAt", "asc"), limit(100)),
    s => onData(s.docs.map(d => ({ id: d.id, ...d.data() }))), onError);
}

// SAVED POSTS, BLOCKS, REPORTS, GROUPS, EVENTS, MARKETPLACE
export async function savePost(postId) {
  const u = currentUser(); if (!u) throw new Error("Dura seeni.");
  await setDoc(doc(db, "users", u.uid, "savedPosts", postId),
    { postId, createdAt: serverTimestamp() });
}
export async function unsavePost(postId) {
  const u = currentUser(); if (!u) throw new Error("Dura seeni.");
  await deleteDoc(doc(db, "users", u.uid, "savedPosts", postId));
}
export async function blockUser(otherUid) {
  const u = currentUser();
  if (!u || u.uid === otherUid) throw new Error("User sirrii miti.");
  await setDoc(doc(db, "users", u.uid, "blocks", otherUid),
    { uid: otherUid, createdAt: serverTimestamp() });
}
export async function reportContent({ targetId, targetType, reason }) {
  const u = currentUser(); if (!u) throw new Error("Dura seeni.");
  return addDoc(collection(db, "reports"), {
    reporterUid: u.uid, targetId: String(targetId).slice(0, 128),
    targetType: String(targetType).slice(0, 30),
    reason: String(reason).slice(0, 1000),
    createdAt: serverTimestamp(), status: "open"
  });
}
export async function createGroup(name, description = "") {
  const u = currentUser(); if (!u) throw new Error("Dura seeni.");
  const group = await addDoc(collection(db, "groups"), {
    ownerUid: u.uid, name: String(name).trim().slice(0, 80),
    description: String(description).slice(0, 500),
    visibility: "private", createdAt: serverTimestamp()
  });
  await setDoc(doc(db, "groups", group.id, "members", u.uid), {
    uid: u.uid, role: "owner", joinedAt: serverTimestamp()
  });
  return group;
}
export async function createEvent({ title, description = "", startsAt }) {
  const u = currentUser(); if (!u) throw new Error("Dura seeni.");
  return addDoc(collection(db, "events"), {
    ownerUid: u.uid, title: String(title).trim().slice(0, 100),
    description: String(description).slice(0, 1000),
    startsAt, createdAt: serverTimestamp()
  });
}
export async function createMarketplaceListing({
  title, description, price, currency = "ETB"
}) {
  const u = currentUser(); if (!u) throw new Error("Dura seeni.");
  const amount = Number(price);
  if (!title?.trim() || !Number.isFinite(amount) || amount < 0) {
    throw new Error("Maqaa fi gatii sirrii galchi.");
  }
  return addDoc(collection(db, "marketplace"), {
    ownerUid: u.uid, title: title.trim().slice(0, 100),
    description: String(description).slice(0, 1000),
    price: amount, currency, createdAt: serverTimestamp(), status: "active"
  });
}

// SMALL SAFE DOM HELPERS
function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function actionButton(label, onClick, className = "saalim-action") {
  const button = make("button", className, label);
  button.type = "button";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try { await onClick(); }
    catch (e) { setStatus(e.message || "Dogoggorri uumame.", true); }
    finally { button.disabled = false; }
  });
  return button;
}
function addFeedStyles() {
  if (document.getElementById("saalim-feed-styles")) return;
  const style = make("style");
  style.id = "saalim-feed-styles";
  style.textContent = `
    #fbFeed .saalim-post{background:#fff;color:#222;border:1px solid #e5e7eb;border-radius:14px;padding:14px;margin:14px 0;overflow-wrap:anywhere}
    #fbFeed .saalim-post p{white-space:pre-wrap}
    #fbFeed .saalim-actions{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}
    #fbFeed .saalim-action{border:1px solid #d1d5db;border-radius:20px;background:#f8fafc;padding:7px 11px;cursor:pointer}
    #fbFeed .saalim-action:disabled{opacity:.6}
    #fbFeed .saalim-active{background:#dbeafe;border-color:#2563eb}
    #fbFeed .saalim-comment{border-top:1px solid #eee;padding:9px 0}
    #fbFeed .saalim-reply{margin:7px 0 7px 18px;padding-left:9px;border-left:2px solid #dbeafe}
    #fbFeed .saalim-form{display:flex;gap:7px;margin:8px 0}
    #fbFeed .saalim-form input{min-width:0;flex:1;padding:9px;border:1px solid #ccc;border-radius:9px}
    #fbFeed .saalim-form button{padding:8px 12px;border:0;border-radius:9px;background:#1877f2;color:white}
    #fbFeed .saalim-count{font-size:13px;color:#555}
  `;
  document.head.append(style);
}

function renderPost(post, host) {
  const card = make("article", "saalim-post");
  card.dataset.postId = post.id;
  const author = make("strong", "", post.displayName || "SAALIM S user");
  card.append(author);
  if (post.text) card.append(make("p", "", post.text));

  if (post.mediaUrl && post.mediaType?.startsWith("image/")) {
    const img = make("img");
    img.src = post.mediaUrl; img.alt = "Post media"; img.loading = "lazy";
    img.style.maxWidth = "100%"; img.style.borderRadius = "10px";
    card.append(img);
  } else if (post.mediaUrl && post.mediaType?.startsWith("video/")) {
    const video = make("video");
    video.src = post.mediaUrl; video.controls = true; video.playsInline = true;
    video.style.maxWidth = "100%"; card.append(video);
  }

  const reactionArea = make("div", "saalim-actions");
  const reactionCount = make("div", "saalim-count", "Reactions: ...");
  const reactions = [
    ["like", "👍 Like"], ["love", "❤️ Love"],
    ["care", "🤗 Care"], ["sad", "😢 Sad"]
  ];
  const reactionButtons = new Map();
  for (const [key, label] of reactions) {
    const button = actionButton(label, () => setReaction(post.id, key));
    reactionButtons.set(key, button);
    reactionArea.append(button);
  }
  card.append(reactionArea, reactionCount);

  const commentsTitle = make("strong", "", "💬 Comments");
  const commentsList = make("div", "saalim-comments");
  const commentForm = make("form", "saalim-form");
  const commentInput = make("input");
  commentInput.type = "text"; commentInput.maxLength = 1500;
  commentInput.placeholder = "Comment barreessi...";
  const commentSend = make("button", "", "Ergi");
  commentSend.type = "submit";
  commentForm.append(commentInput, commentSend);
  commentForm.addEventListener("submit", async event => {
    event.preventDefault();
    try {
      await addComment(post.id, commentInput.value);
      commentInput.value = "";
    } catch (e) { setStatus(e.message, true); }
  });

  const shareButton = actionButton("🔗 Share", async () => {
    const shareUrl = new URL(location.href);
    shareUrl.searchParams.set("post", post.id);
    if (navigator.share) {
      await navigator.share({ title: "SAALIM S", text: "Post SAALIM S", url: shareUrl.href });
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareUrl.href);
      setStatus("Link postii copy ta'eera.");
    } else {
      window.prompt("Link postii kana copy godhi:", shareUrl.href);
    }
  });
  card.append(commentsTitle, commentsList, commentForm, shareButton);
  host.append(card);

  const user = currentUser();
  const reactionsRef = collection(db, "posts", post.id, "likes");
  feedStops.push(onSnapshot(reactionsRef, snap => {
    const counts = { like: 0, love: 0, care: 0, sad: 0 };
    let mine = "";
    snap.forEach(item => {
      const value = item.data().reaction || "like";
      if (Object.prototype.hasOwnProperty.call(counts, value)) counts[value]++;
      if (user && item.id === user.uid) mine = value;
    });
    reactionCount.textContent =
      `👍 ${counts.like}  ❤️ ${counts.love}  🤗 ${counts.care}  😢 ${counts.sad}`;
    for (const [key, button] of reactionButtons) {
      button.classList.toggle("saalim-active", key === mine);
    }
  }, error => console.warn("Reaction listener:", error)));

  const commentsRef = query(collection(db, "posts", post.id, "comments"),
    orderBy("createdAt", "asc"), limit(100));
  feedStops.push(onSnapshot(commentsRef, snap => {
    commentsList.replaceChildren();
    for (const commentDoc of snap.docs) {
      const comment = { id: commentDoc.id, ...commentDoc.data() };
      const item = make("div", "saalim-comment");
      item.append(make("strong", "", comment.displayName || "User"));
      item.append(make("span", "", `: ${comment.text || ""}`));

      const replyList = make("div");
      replyList.className = "saalim-replies";
      const replyForm = make("form", "saalim-form");
      const replyInput = make("input");
      replyInput.type = "text"; replyInput.maxLength = 1000;
      replyInput.placeholder = "Deebii barreessi...";
      const replySend = make("button", "", "Deebii");
      replySend.type = "submit";
      replyForm.append(replyInput, replySend);
      replyForm.addEventListener("submit", async event => {
        event.preventDefault();
        try {
          await addReply(post.id, comment.id, replyInput.value);
          replyInput.value = "";
        } catch (e) { setStatus(e.message, true); }
      });
      item.append(replyList, replyForm);
      commentsList.append(item);

      const repliesQuery = query(
        collection(db, "posts", post.id, "comments", comment.id, "replies"),
        orderBy("createdAt", "asc"), limit(50)
      );
      feedStops.push(onSnapshot(repliesQuery, repliesSnap => {
        replyList.replaceChildren();
        repliesSnap.forEach(replyDoc => {
          const reply = replyDoc.data();
          const row = make("div", "saalim-reply");
          row.append(make("strong", "", reply.displayName || "User"));
          row.append(make("span", "", `: ${reply.text || ""}`));
          replyList.append(row);
        });
      }, error => console.warn("Reply listener:", error)));
    }
  }, error => setStatus("Comment: " + error.message, true)));
}

function drawFirebasePosts(items) {
  const host = el("fbFeed");
  if (!host) return;
  stopFeedListeners();
  host.replaceChildren();
  items.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  if (!items.length) {
    host.append(make("p", "", "Ammaaf post hin jiru."));
    return;
  }
  for (const post of items) renderPost(post, host);
}

// EXISTING PAGE BUTTONS
el("fbRegister")?.addEventListener("click", async () => {
  try {
    await register(el("fbEmail").value, el("fbPassword").value,
      el("fbDisplayName")?.value || "SAALIM S User");
    setStatus("Account uumame. Email kee mirkaneessi.");
  } catch (e) { setStatus(e.message, true); }
});
el("fbLogin")?.addEventListener("click", async () => {
  try { await login(el("fbEmail").value, el("fbPassword").value); setStatus("Seenteetta."); }
  catch (e) { setStatus(e.message, true); }
});
el("fbLogout")?.addEventListener("click", async () => {
  try { await logout(); setStatus("Baateetta."); }
  catch (e) { setStatus(e.message, true); }
});
el("fbPublish")?.addEventListener("click", async () => {
  const button = el("fbPublish");
  if (button) button.disabled = true;
  try {
    await createPost({
      text: el("fbPostText")?.value || "",
      file: el("fbMedia")?.files?.[0] || null,
      visibility: el("fbVisibility")?.value || "private"
    });
    if (el("fbPostText")) el("fbPostText").value = "";
    if (el("fbMedia")) el("fbMedia").value = "";
    setStatus("Post galmaa’e.");
  } catch (e) { setStatus(e.message, true); }
  finally { if (button) button.disabled = false; }
});

addFeedStyles();

onAuthStateChanged(auth, user => {
  if (stopPublicFeed) { stopPublicFeed(); stopPublicFeed = null; }
  if (stopMine) { stopMine(); stopMine = null; }
  stopFeedListeners();

  if (!user) {
    setStatus("Hin seenne. Account uumi ykn seeni.");
    if (el("fbFeed")) el("fbFeed").replaceChildren();
    return;
  }

  setStatus(`Online: ${user.displayName || user.uid.slice(0, 8)}`);
  let publicItems = [];
  let ownItems = [];
  const refresh = () => {
    const all = new Map();
    [...publicItems, ...ownItems].forEach(post => all.set(post.id, post));
    drawFirebasePosts([...all.values()]);
  };

  stopPublicFeed = listenPublicFeed(
    posts => { publicItems = posts; refresh(); },
    error => setStatus("Feed: " + error.message, true)
  );

  stopMine = onSnapshot(
    query(collection(db, "posts"), where("uid", "==", user.uid),
      orderBy("createdAt", "desc"), limit(40)),
    snap => { ownItems = snap.docs.map(d => ({ id: d.id, ...d.data() })); refresh(); },
    error => setStatus("Posts kee: " + error.message, true)
  );
});
