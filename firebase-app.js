import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendEmailVerification, updateProfile } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, getDoc, addDoc, updateDoc, deleteDoc, query, where, orderBy, limit, onSnapshot, serverTimestamp, runTransaction, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-storage.js";
import { firebaseConfig } from "./firebase-config.js";

// SAALIM S: client SDK. Never place Admin SDK credentials in this file.
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const currentUser = () => auth.currentUser;
const el = id => document.getElementById(id);
const setStatus = (message, bad=false) => { const n=el('fbAuthStatus'); if(n){n.textContent=message;n.style.color=bad?'#b42318':'#1877f2';} };
let stopPublicFeed = null;

export async function register(email, password, displayName) {
  if (!displayName?.trim() || password.length < 10) throw new Error('Maqaa agarsiisaa galchi; password yoo xiqqaate qubee 10 haa qabaatu.');
  const c = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await updateProfile(c.user, {displayName: displayName.trim()});
  await setDoc(doc(db,'users',c.user.uid), {uid:c.user.uid, displayName:displayName.trim(), bio:'', photoURL:'', profileVisibility:'private', createdAt:serverTimestamp(), updatedAt:serverTimestamp()});
  await sendEmailVerification(c.user);
  return c.user;
}
export async function login(email,password){ return (await signInWithEmailAndPassword(auth,email.trim(),password)).user; }
export async function logout(){ await signOut(auth); }
export async function updateMyProfile(fields){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.');
  const allowed={displayName:String(fields.displayName||'').trim().slice(0,60),bio:String(fields.bio||'').slice(0,300),profileVisibility:['private','friends','public'].includes(fields.profileVisibility)?fields.profileVisibility:'private',updatedAt:serverTimestamp()};
  await updateDoc(doc(db,'users',u.uid),allowed);
}
export async function uploadMyMedia(file, folder='post-media'){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.');
  if(!file) throw new Error('Faayila filadhu.');
  const ok=file.type.startsWith('image/') || file.type.startsWith('video/');
  if(!ok) throw new Error('Suuraa ykn viidiyoo qofa.');
  const max= file.type.startsWith('image/') ? 8 : 30;
  if(file.size>max*1024*1024) throw new Error(`Faayilli ${max} MB caaluu hin qabu.`);
  const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
  const path=`${folder}/${u.uid}/${Date.now()}-${safe}`;
  const r=ref(storage,path); await uploadBytes(r,file,{contentType:file.type});
  return {url:await getDownloadURL(r),path,type:file.type,size:file.size};
}
export async function createPost({text='',file=null,visibility='private'}){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.');
  text=String(text).trim(); if(!text&&!file) throw new Error('Barreeffama ykn media galchi.');
  let media={url:'',path:'',type:''}; if(file) media=await uploadMyMedia(file);
  const p={uid:u.uid,displayName:u.displayName||'SAALIM S user',text:text.slice(0,5000),mediaUrl:media.url,mediaPath:media.path,mediaType:media.type,visibility:['private','friends','public'].includes(visibility)?visibility:'private',createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
  return await addDoc(collection(db,'posts'),p);
}
export function listenPublicFeed(onData,onError){
  if(stopPublicFeed) stopPublicFeed();
  const q=query(collection(db,'posts'),where('visibility','==','public'),orderBy('createdAt','desc'),limit(40));
  stopPublicFeed=onSnapshot(q,s=>onData(s.docs.map(d=>({id:d.id,...d.data()}))),onError);
  return ()=>{if(stopPublicFeed){stopPublicFeed();stopPublicFeed=null;}};
}
export async function listenMyPosts(onData,onError){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.');
  return onSnapshot(query(collection(db,'posts'),where('uid','==',u.uid),orderBy('createdAt','desc'),limit(40)),s=>onData(s.docs.map(d=>({id:d.id,...d.data()}))),onError);
}
export async function deleteMyPost(postId){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.');
  const r=doc(db,'posts',postId), s=await getDoc(r); if(!s.exists()||s.data().uid!==u.uid) throw new Error('Post kana haquu hin dandeessu.');
  const data=s.data(); await deleteDoc(r); if(data.mediaPath){try{await deleteObject(ref(storage,data.mediaPath));}catch(e){console.warn('Media cleanup failed',e);}}
}
export async function toggleLike(postId){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.');
  const likeRef=doc(db,'posts',postId,'likes',u.uid);
  await runTransaction(db,async tx=>{const s=await tx.get(likeRef); if(s.exists()) tx.delete(likeRef); else tx.set(likeRef,{uid:u.uid,createdAt:serverTimestamp()});});
}
export async function addComment(postId,text){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.');
  text=String(text).trim(); if(!text||text.length>1500) throw new Error('Comment gabaabaa galchi (1–1500).');
  return addDoc(collection(db,'posts',postId,'comments'),{uid:u.uid,displayName:u.displayName||'User',text,createdAt:serverTimestamp()});
}
export async function sendFriendRequest(toUid){
  const u=currentUser(); if(!u||!toUid||toUid===u.uid) throw new Error('Namicha sirrii filadhu.');
  const block=await getDoc(doc(db,'users',toUid,'blocks',u.uid)); if(block.exists()) throw new Error('Request kana erguun hin danda’amu.');
  return addDoc(collection(db,'friendRequests'),{fromUid:u.uid,toUid,status:'pending',createdAt:serverTimestamp()});
}
export async function respondFriendRequest(requestId,accept){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.');
  const rr=doc(db,'friendRequests',requestId);
  await runTransaction(db,async tx=>{const s=await tx.get(rr); if(!s.exists()||s.data().toUid!==u.uid||s.data().status!=='pending') throw new Error('Request kana deebisuu hin dandeessu.'); const d=s.data(); tx.update(rr,{status:accept?'accepted':'rejected',respondedAt:serverTimestamp()}); if(accept){tx.set(doc(db,'friendships',d.fromUid,'users',d.toUid),{uid:d.toUid,requestId,createdAt:serverTimestamp()});tx.set(doc(db,'friendships',d.toUid,'users',d.fromUid),{uid:d.fromUid,requestId,createdAt:serverTimestamp()});}});
}
export async function createChat(otherUid){
  const u=currentUser(); if(!u||!otherUid||u.uid===otherUid) throw new Error('Nama namaa filadhu.');
  const [a,b]=[u.uid,otherUid].sort();
  const [ab,ba]=await Promise.all([getDoc(doc(db,'friendships',a,'users',b)),getDoc(doc(db,'friendships',b,'users',a))]);
  if(!ab.exists()||!ba.exists()) throw new Error('Chat jalqabuuf dura hiriyyaa mirkanaa’e ta’uu qabu.');
  const chatId=[a,b].join('_');
  await setDoc(doc(db,'chats',chatId),{participantUids:[a,b],createdAt:serverTimestamp()},{merge:true});
  return chatId;
}
export async function sendMessage(chatId,text){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.'); text=String(text).trim();
  if(!text||text.length>3000) throw new Error('Ergaa gabaabaa galchi.');
  const chat=await getDoc(doc(db,'chats',chatId)); if(!chat.exists()||!chat.data().participantUids.includes(u.uid)) throw new Error('Chat kana hin argattu.');
  return addDoc(collection(db,'chats',chatId,'messages'),{senderUid:u.uid,text,createdAt:serverTimestamp()});
}
export function listenMessages(chatId,onData,onError){
  const u=currentUser(); if(!u) throw new Error('Dura seeni.');
  return onSnapshot(query(collection(db,'chats',chatId,'messages'),orderBy('createdAt','asc'),limit(100)),s=>onData(s.docs.map(d=>({id:d.id,...d.data()}))),onError);
}
export async function savePost(postId){const u=currentUser();if(!u)throw new Error('Dura seeni.');await setDoc(doc(db,'users',u.uid,'savedPosts',postId),{postId,createdAt:serverTimestamp()});}
export async function unsavePost(postId){const u=currentUser();if(!u)throw new Error('Dura seeni.');await deleteDoc(doc(db,'users',u.uid,'savedPosts',postId));}
export async function blockUser(otherUid){const u=currentUser();if(!u||u.uid===otherUid)throw new Error('User sirrii miti.');await setDoc(doc(db,'users',u.uid,'blocks',otherUid),{uid:otherUid,createdAt:serverTimestamp()});}
export async function reportContent({targetId,targetType,reason}){const u=currentUser();if(!u)throw new Error('Dura seeni.');return addDoc(collection(db,'reports'),{reporterUid:u.uid,targetId:String(targetId).slice(0,128),targetType:String(targetType).slice(0,30),reason:String(reason).slice(0,1000),createdAt:serverTimestamp(),status:'open'});}
export async function createGroup(name,description=''){const u=currentUser();if(!u)throw new Error('Dura seeni.');const g=await addDoc(collection(db,'groups'),{ownerUid:u.uid,name:String(name).trim().slice(0,80),description:String(description).slice(0,500),visibility:'private',createdAt:serverTimestamp()});await setDoc(doc(db,'groups',g.id,'members',u.uid),{uid:u.uid,role:'owner',joinedAt:serverTimestamp()});return g;}
export async function createEvent({title,description='',startsAt}){const u=currentUser();if(!u)throw new Error('Dura seeni.');return addDoc(collection(db,'events'),{ownerUid:u.uid,title:String(title).trim().slice(0,100),description:String(description).slice(0,1000),startsAt,createdAt:serverTimestamp()});}
export async function createMarketplaceListing({title,description,price,currency='ETB'}){const u=currentUser();if(!u)throw new Error('Dura seeni.');const n=Number(price);if(!title?.trim()||!Number.isFinite(n)||n<0)throw new Error('Maqaa fi gatii sirrii galchi.');return addDoc(collection(db,'marketplace'),{ownerUid:u.uid,title:title.trim().slice(0,100),description:String(description).slice(0,1000),price:n,currency,createdAt:serverTimestamp(),status:'active'});}

// Bridge the existing starter panel in index.html.
el('fbRegister')?.addEventListener('click',async()=>{try{await register(el('fbEmail').value,el('fbPassword').value,el('fbDisplayName')?.value||'SAALIM S User');setStatus('Account uumame. Email kee mirkaneessi.');}catch(e){setStatus(e.message,true);}});
el('fbLogin')?.addEventListener('click',async()=>{try{await login(el('fbEmail').value,el('fbPassword').value);setStatus('Seenteetta.');}catch(e){setStatus(e.message,true);}});
el('fbLogout')?.addEventListener('click',async()=>{try{await logout();setStatus('Baateetta.');}catch(e){setStatus(e.message,true);}});
el('fbPublish')?.addEventListener('click',async()=>{try{await createPost({text:el('fbPostText').value,file:el('fbMedia').files[0],visibility:el('fbVisibility')?.value||'private'});el('fbPostText').value='';el('fbMedia').value='';setStatus('Post galmaa’e.');}catch(e){setStatus(e.message,true);}});
let stopPublic=null, stopMine=null;
function drawFirebasePosts(items){
  const host=el('fbFeed'); if(!host) return;
  host.replaceChildren();
  items.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
  for(const p of items){
    const card=document.createElement('article'); card.className='post';
    const author=document.createElement('b'); author.textContent=p.displayName||'SAALIM S user';
    const body=document.createElement('p'); body.textContent=p.text||''; card.append(author,body);
    if(p.mediaUrl&&p.mediaType?.startsWith('image/')){const img=document.createElement('img');img.src=p.mediaUrl;img.alt='Post media';img.loading='lazy';img.style.maxWidth='100%';card.append(img);}
    if(p.mediaUrl&&p.mediaType?.startsWith('video/')){const v=document.createElement('video');v.src=p.mediaUrl;v.controls=true;v.playsInline=true;v.style.maxWidth='100%';card.append(v);}
    host.append(card);
  }
}
onAuthStateChanged(auth,u=>{
  if(stopPublic){stopPublic();stopPublic=null;} if(stopMine){stopMine();stopMine=null;}
  if(!u){setStatus('Hin seenne. Account uumi ykn seeni.');if(el('fbFeed'))el('fbFeed').replaceChildren();return;}
  setStatus(`Online: ${u.displayName||u.uid.slice(0,8)}`);
  let publicItems=[], ownItems=[];
  const refresh=()=>{const all=new Map();[...publicItems,...ownItems].forEach(p=>all.set(p.id,p));drawFirebasePosts([...all.values()]);};
  stopPublic=listenPublicFeed(v=>{publicItems=v;refresh();},e=>setStatus('Feed: '+e.message,true));
  stopMine=onSnapshot(query(collection(db,'posts'),where('uid','==',u.uid),orderBy('createdAt','desc'),limit(40)),s=>{ownItems=s.docs.map(d=>({id:d.id,...d.data()}));refresh();},e=>setStatus('Posts koo: '+e.message,true));
});
