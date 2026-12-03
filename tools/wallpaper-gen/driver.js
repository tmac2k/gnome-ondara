// Ondara wallpaper driver — paste this whole file into the browser pane's javascript tool
// while a ChatGPT tab is open, then append one call at the bottom:
//
//   New theme:   __run('<theme-id>', <palette string from palettes.json>, <avoid list from avoid.txt>);
//   Resume:      open the theme's chat URL first, then  __run('<theme-id>', null, '');
//
// Resume works because __run first scrolls the whole chat, collects any images already there
// (in order, as 01..N) and continues with N+1. When done (or on error) it POSTs every image
// it holds to http://127.0.0.1:8765/upload (serve.py), which saves them into out/ and appends
// a "[meta] theme=..." line to out/_log.txt. That POST navigates the tab away, which also
// ends the script. Needs localStorage.ondara_brief (the text of brief.md) — see PLAN.md.
window.__S={log:[],state:'init'};window.__F={};
const sl=ms=>new Promise(r=>setTimeout(r,ms));
const STY=['','Geometric Minimalism','Atmospheric Pixel Art (true pixel art: chunky clearly visible square pixels as if drawn at about 480x270 and scaled up with nearest-neighbor, limited palette, dithering)','Japanese Environmental Illustration','Retro-Futurist Poster Art','Traditional Painterly Art','Cinematic Science Fiction'];
const ed=()=>[...document.querySelectorAll('.ProseMirror[contenteditable=true]')].find(e=>e.offsetParent&&e.getBoundingClientRect().width>0);
const frm=()=>ed()?.closest('form');
const gimgs=()=>[...document.querySelectorAll('main img')].filter(i=>i.alt.startsWith('Generated image')&&i.complete&&i.naturalWidth>800);
const scroller=()=>[...document.querySelectorAll('main *')].find(e=>e.scrollHeight>e.clientHeight+200&&/auto|scroll/.test(getComputedStyle(e).overflowY));
const bottom=()=>{const sc=scroller();if(sc)sc.scrollTop=sc.scrollHeight;};
const lastText=()=>(document.querySelector('main')?.innerText||'').slice(-300);
const blobOf=async i=>await fetch(i.src).then(r=>r.blob());
const conv=()=>{const m=document.querySelector('main')?.innerText||'';const f=frm()?.innerText||'';return m.length-f.length;};
const clr=async()=>{let e=ed();if(e&&e.innerText.trim()){e.focus();document.execCommand('selectAll');document.execCommand('delete');await sl(500);}
 e=ed();if(e&&e.innerText.trim()){const r=document.createRange();r.selectNodeContents(e);const s=getSelection();s.removeAllRanges();s.addRange(r);e.dispatchEvent(new InputEvent('beforeinput',{inputType:'deleteContentBackward',bubbles:true,cancelable:true}));await sl(400);}
 e=ed();if(e&&e.innerText.trim()){e.innerHTML='<p><br></p>';e.dispatchEvent(new Event('input',{bubbles:true}));await sl(600);}};
window.__go=async(txt)=>{let el;for(let a=0;a<30&&!(el=ed());a++)await sl(1000);if(!el)return 'noeditor';
 await clr();if(ed().innerText.trim())return 'notempty';bottom();await sl(1000);const before=conv();
 el=ed();el.focus();document.execCommand('insertText',false,txt);await sl(1200);
 if(!ed().innerText.trim()){el=ed();el.focus();const d=new DataTransfer();d.setData('text/plain',txt);el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));await sl(1500);}
 if(!ed().innerText.trim())return 'insertfail';
 for(let a=0;a<12;a++){if(conv()>before+40||!ed()?.innerText.trim()){await sl(2000);await clr();return 'sent';}
  const e2=ed();if(a%2===0)e2&&e2.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));
  else{const b=frm()?.querySelector('button[type=submit]');if(b&&!b.disabled&&/send/i.test(b.getAttribute('aria-label')||''))b.click();}
  await sl(4000);}await clr();return 'stuck';};
window.__submit=(theme,err)=>{const f=document.createElement('form');f.method='POST';f.action='http://127.0.0.1:8765/upload';f.enctype='multipart/form-data';f.style.display='none';const dt=new DataTransfer();for(const k of Object.keys(__F))dt.items.add(__F[k]);const inp=document.createElement('input');inp.type='file';inp.name='files';inp.multiple=true;inp.files=dt.files;f.appendChild(inp);const m=document.createElement('textarea');m.name='meta';m.value='theme='+theme+' n='+Object.keys(__F).join(',')+' url='+location.href+(err?' ERR '+err:'');f.appendChild(m);document.body.appendChild(f);f.submit();};
window.__run=async(theme,first,avoid,subj)=>{subj=subj||[];const S=__S;S.theme=theme;S.state='run';const seenSrc=new Set(),seenSize=[];
 try{for(let t=0;t<60&&!ed();t++)await sl(500);await sl(8000);
  const sc=scroller();
  if(sc&&gimgs().length){for(let k=0;k<5;k++){sc.scrollTop=0;await sl(1500);}
   for(let y=0;y<=sc.scrollHeight+800;y+=400){sc.scrollTop=y;await sl(1000);
    for(const i of gimgs()){if(seenSrc.has(i.src))continue;seenSrc.add(i.src);const b=await blobOf(i);if(seenSize.includes(b.size))continue;seenSize.push(b.size);const k=seenSize.length;__F[k]=new File([b],theme+'-0'+k+(b.type.includes('png')?'.png':'.jpg'),{type:b.type});}}}
  let n=seenSize.length+1;S.log.push('resume at '+n);bottom();
  for(;n<=6;n++){
   const msg=n===1?localStorage.ondara_brief.replace('{{P}}',first)+'\n\n## 8. Variety across collections\n\nThis is one of many palette collections. Let the theme name and its mood inspire fresh, unexpected subjects. Do not reuse subjects or compositions from any previous conversation. These subjects are already taken by other collections and must NOT be used: '+avoid+'.'+(subj.length?'\n\nAssigned subjects for this collection (use exactly these, one per wallpaper, in this order): '+subj.map((x,i)=>'0'+(i+1)+' '+x).join('; ')+'.':''):'Great. Now create Wallpaper 0'+n+' — '+STY[n]+'.'+(subj[n-1]?' Subject: '+subj[n-1]+'.':'')+' Follow the brief: a completely new subject, composition, camera angle and dominant palette colors compared with the previous wallpapers, and none of the excluded subjects. Use strictly the supplied palette colors (no outside hues). 16:9 landscape, no text, no logos.';
   const r=await __go(msg);S.log.push(n+':'+r);if(r!=='sent'&&r!=='stuck'){S.state='err';S.err='send failed '+n+' '+r;break;}
   let cand=null,stable=0,got=false,nudges=0,idle=0;
   for(let t=0;t<150&&!got;t++){await sl(5000);bottom();const L=gimgs().filter(i=>!seenSrc.has(i.src)).pop();
    if(!L){stable=0;idle++;if(idle>=30&&nudges<2){nudges++;idle=0;S.log.push(n+':nudge '+await __go('Please generate Wallpaper 0'+n+' ('+STY[n].split(' (')[0]+') now as an image.'));}continue;}
    idle=0;if(cand===L.src)stable++;else{cand=L.src;stable=0;}
    if(stable>=4){seenSrc.add(L.src);const b=await blobOf(L);if(seenSize.includes(b.size)){cand=null;continue;}seenSize.push(b.size);
     __F[n]=new File([b],theme+'-0'+n+(b.type.includes('png')?'.png':'.jpg'),{type:b.type});got=true;S.log.push('got '+n);}}
   if(!got){S.state='err';S.err='no image '+n+': '+lastText();break;}
   await sl(5000);}
  if(S.state==='run')S.state='ok';}catch(e){S.state='err';S.err=String(e);}
 __submit(theme,S.state==='ok'?'':S.err);};
