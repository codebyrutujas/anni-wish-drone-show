(() => {
  "use strict";

  const canvas = document.getElementById("show");
  const ctx = canvas.getContext("2d", { alpha: false });
  const welcome = document.getElementById("welcome");
  const controls = document.getElementById("controls");
  const fileInput = document.getElementById("fileInput");
  const nameInput = document.getElementById("nameInput");
  const soundIcon = document.getElementById("soundIcon");

  let W = 0, H = 0, DPR = 1, portrait = null, skyline = null;
  let drones = [], nameDots = [], rockets = [], bursts = [], cityBoxes = [];
  let loopStart = performance.now(), lastTime = 0, phaseTime = 14;
  let liveName = "", photoSrc = "", controlsTimer = 0, audio = null, soundOn = false;
  let mouseVisible = true, saveMode = false;

  const rand = (() => { let s = 0x6d2b79f5; return () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
  const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
  const smoother = x => { x=clamp(x,0,1); return x*x*x*(x*(x*6-15)+10); };
  const smoothstep = (a,b,x) => smoother((x-a)/(b-a));
  const mix = (a,b,t) => a+(b-a)*t;

  function icon(on) {
    soundIcon.innerHTML = on
      ? '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>'
      : '<path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/>';
  }

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx.setTransform(DPR,0,0,DPR,0,0);
    buildSkyline();
    if (portrait) rebuildPortrait();
  }

  function buildSkyline() {
    skyline = document.createElement("canvas");
    skyline.width = Math.round(W * DPR); skyline.height = Math.round(H * DPR);
    const c = skyline.getContext("2d"); c.setTransform(DPR,0,0,DPR,0,0);
    const horizon = H*.965;
    let x = 0, cr = Math.random;
    cityBoxes = [];
    while (x < W) {
      const bw = (18 + rand()*55)*clamp(W/1100,.45,1);
      const bh = H*(.03 + rand()*rand()*(W>H?.10:.07));
      c.fillStyle="#030306"; c.fillRect(x,horizon-bh,bw,bh);
      cityBoxes.push([x,horizon-bh,bw,bh]);
      if (rand()<.12) { c.fillRect(x+bw*.5,horizon-bh-H*.025,2,H*.025); }
      c.fillStyle="rgba(255,215,160,.32)";
      for (let wx=x+3; wx<x+bw-2; wx+=6) {
        for (let wy=horizon-bh+5; wy<horizon-2; wy+=7) {
          if (rand()<.06) c.fillRect(wx,wy,2,2);
        }
      }
      x += bw;
    }
    const g=c.createLinearGradient(0,H*.80,0,horizon);
    g.addColorStop(0,"rgba(70,35,90,0)");
    g.addColorStop(1,"rgba(90,45,80,.45)");
    c.fillStyle=g; c.fillRect(0,H*.8,W,horizon-H*.8);
    c.fillStyle="#000"; c.fillRect(0,horizon,W,H-horizon);
  }

  function percentile(a,p) {
    if (!a.length) return 0;
    const b=[...a].sort((x,y)=>x-y);
    return b[Math.floor(clamp(p,0,1)*(b.length-1))];
  }

  function processPhoto(src) {
    const img = new Image();
    img.onload = () => {
      const aw = 360, ah = Math.round(img.height/img.width*360);
      const off = document.createElement("canvas"); off.width=aw; off.height=ah;
      const c=off.getContext("2d",{willReadFrequently:true}); c.drawImage(img,0,0,aw,ah);
      const photoCanvas=document.createElement("canvas");photoCanvas.width=aw;photoCanvas.height=ah;
      photoCanvas.getContext("2d").drawImage(img,0,0,aw,ah);
      let data=c.getImageData(0,0,aw,ah);
      const px=data.data;

      // Learn the border background and remove it with a flood fill.
      const samples=[];
      for(let y=0;y<Math.ceil(ah*.62);y++) for(let x=0;x<aw;x++) {
        if(y<3 || x<3 || x>=aw-3) { const i=(y*aw+x)*4; samples.push([px[i],px[i+1],px[i+2]]); }
      }
      let means=[];
      for(let k=0;k<4;k++) { const i=Math.floor(k*samples.length/4); means[k]=samples[i]?[...samples[i]]:[128,128,128]; }
      for(let it=0;it<10;it++) {
        const sums=means.map(()=>[0,0,0,0]);
        for(const s of samples) {
          let bi=0,bd=1e9;
          for(let k=0;k<4;k++){const d=(s[0]-means[k][0])**2+(s[1]-means[k][1])**2+(s[2]-means[k][2])**2;if(d<bd){bd=d;bi=k}}
          sums[bi][0]+=s[0];sums[bi][1]+=s[1];sums[bi][2]+=s[2];sums[bi][3]++;
        }
        for(let k=0;k<4;k++) if(sums[k][3]) means[k]=[sums[k][0]/sums[k][3],sums[k][1]/sums[k][3],sums[k][2]/sums[k][3]];
      }
      const counts=means.map(()=>0);
      const dists=[];
      for(const s of samples) {let bd=1e9,bi=0;for(let k=0;k<4;k++){const d=Math.sqrt((s[0]-means[k][0])**2+(s[1]-means[k][1])**2+(s[2]-means[k][2])**2);if(d<bd){bd=d;bi=k}} counts[bi]++;dists.push(bd)}
      const kept=means.map((m,k)=>counts[k]>=samples.length*.10?m:null).filter(Boolean);
      const spread=percentile(dists,.85);
      const tol=clamp(spread*1.6+16,24,72);
      const bg=new Uint8Array(aw*ah), mask=new Uint8Array(aw*ah);
      const bgDistance=new Float32Array(aw*ah);
      for(let y=0;y<ah;y++) for(let x=0;x<aw;x++){
        const i=(y*aw+x)*4, r=px[i],g=px[i+1],b=px[i+2];
        let bd=255*3;
        for(const m of kept) bd=Math.min(bd,Math.sqrt((r-m[0])**2+(g-m[1])**2+(b-m[2])**2));
        bgDistance[y*aw+x]=bd;
        mask[y*aw+x]=(bd<tol&&px[i+3]>=128)?1:0;
      }
      const protect=(x,y,fx,fy,rx,ry)=>((x-fx)/rx)**2+((y-fy)/ry)**2<1;
      const fill=(rx,ry) => {
        const seen=new Uint8Array(aw*ah), q=[];
        const add=(x,y)=>{if(x<0||x>=aw||y<0||y>=ah)return;const z=y*aw+x;if(!seen[z]&&mask[z]&&!protect(x,y,aw*.5,ah*.42,aw*rx,ah*ry)){seen[z]=1;q.push(z)}};
        for(let x=0;x<aw;x++){add(x,0);add(x,ah-1)} for(let y=0;y<ah;y++){add(0,y);add(aw-1,y)}
        for(let qi=0;qi<q.length;qi++){const z=q[qi],x=z%aw,y=(z/aw)|0;add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1)}
        for(let z=0;z<seen.length;z++) bg[z]=seen[z]?1:0;
      };
      fill(.13,.18);
      fill(.156,.216);
      let subCount=aw*ah-bg.reduce((n,v)=>n+v,0);
      let can=(subCount/(aw*ah)>=.05&&subCount/(aw*ah)<=.92);
      if(!can){
        // Fallback to a soft head-and-shoulders oval.
        for(let y=0;y<ah;y++) for(let x=0;x<aw;x++){
          const dx=(x-aw*.5)/(aw*.34),dy=(y-ah*.38)/(ah*.48);
          bg[y*aw+x]=dx*dx+dy*dy<1?0:1;
        }
      }else{
        // Keep the main subject and other substantial people in group photos.
        const seen=new Uint8Array(aw*ah), components=[];
        for(let y=0;y<ah;y++)for(let x=0;x<aw;x++){
          const start=y*aw+x;
          if(seen[start]||bg[start])continue;
          seen[start]=1;
          const comp=[start],queue=[start];
          for(let qi=0;qi<queue.length;qi++){
            const z=queue[qi],qx=z%aw,qy=(z/aw)|0;
            const neighbors=[[qx-1,qy],[qx+1,qy],[qx,qy-1],[qx,qy+1]];
            for(const [nx,ny] of neighbors){
              if(nx<0||nx>=aw||ny<0||ny>=ah)continue;
              const nz=ny*aw+nx;
              if(!seen[nz]&&!bg[nz]){seen[nz]=1;queue.push(nz);comp.push(nz)}
            }
          }
          components.push(comp);
        }
        for(let i=0;i<bg.length;i++)if(!bg[i])bg[i]=2;
        for(let i=0;i<bg.length;i++)if(bg[i]===2)bg[i]=1;
        const largest=components.reduce((best,comp)=>comp.length>best.length?comp:best,[]);
        const minimumPiece=Math.max(aw*ah*.005,largest.length*.06);
        for(const comp of components){
          if(comp.length<minimumPiece)continue;
          for(let i=0;i<comp.length;i++)bg[comp[i]]=0;
        }
      }

      // Find face-sized skin regions instead of treating the whole person as one face.
      const skin=new Uint8Array(aw*ah);
      const faceSignal=new Uint8Array(aw*ah);
      let colourSpread=0, pixelCount=0;
      for(let i=0;i<aw*ah;i++){
        const p=i*4,r=px[p],g=px[p+1],b=px[p+2];
        const Y=.299*r+.587*g+.114*b;
        const Cb=128-.1687*r-.3313*g+.5*b;
        const Cr=128+.5*r-.4187*g-.0813*b;
        const spread=Math.max(r,g,b)-Math.min(r,g,b);
        if(!bg[i]){colourSpread+=spread;pixelCount++}
        if(Y>25&&Cr>128&&Cr<185&&Cb>72&&Cb<142&&r>b*1.02&&r>=g*.90){
          skin[i]=1;
          if(Cr>148&&Cb<126&&bgDistance[i]>20)faceSignal[i]=1;
        }
      }
      const isMonochrome=pixelCount>0&&colourSpread/pixelCount<16;
      let faceCandidates=[];
      let preferredSecondary=null;

      if(!isMonochrome){
        // Use the unblurred mask so separate nearby faces are not merged.
        const faceSkin=new Uint8Array(skin.length);
        for(let i=0;i<skin.length;i++)if(!bg[i])faceSkin[i]=skin[i];
        const closed=faceSkin;
        const seen=new Uint8Array(closed.length),minimum=Math.max(30,aw*ah*.0004);
        const comps=[];
        for(let y=0;y<ah;y++)for(let x=0;x<aw;x++){
          const start=y*aw+x;
          if(seen[start]||!closed[start])continue;
          seen[start]=1;
          const queue=[start];
          let minX=x,maxX=x,minY=y,maxY=y;
          const rows=new Uint16Array(ah);
          const rowMin=new Uint16Array(ah);rowMin.fill(aw);
          const rowMax=new Uint16Array(ah);
          for(let qi=0;qi<queue.length;qi++){
            const z=queue[qi],qx=z%aw,qy=(z/aw)|0;
            rows[qy]++;
            rowMin[qy]=Math.min(rowMin[qy],qx);
            rowMax[qy]=Math.max(rowMax[qy],qx);
            minX=Math.min(minX,qx);maxX=Math.max(maxX,qx);
            minY=Math.min(minY,qy);maxY=Math.max(maxY,qy);
            for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++){
              if(!ox&&!oy)continue;
              const nx=qx+ox,ny=qy+oy;
              if(nx<0||nx>=aw||ny<0||ny>=ah)continue;
              const nz=ny*aw+nx;
              if(!seen[nz]&&closed[nz]){seen[nz]=1;queue.push(nz)}
            }
          }
          const area=queue.length,width=maxX-minX+1,height=maxY-minY+1;
          if(area<minimum||width<8||height<10||width>aw*.30||height>ah*.36)continue;
          const aspect=height/width,fillRatio=area/(width*height);
          const shape=(aspect>=.7&&aspect<=3)?1:.35;
          const fillScore=fillRatio>.4?1:(fillRatio>.25?.6:.3);
          const edge=minX===0||minY===0||maxX===aw-1||maxY===ah-1?.12:1;
          const large=area>aw*ah*.25?.1:1;
          const cx=(minX+maxX)/2;
          const centrality=clamp(1-Math.abs(cx-aw*.5)/(aw*.5),.1,1);
          const topScore=clamp(1-.65*minY/ah,.35,1);
          const score=Math.sqrt(area)*shape*fillScore*edge*large*centrality*topScore;
          comps.push({score,area,minX,maxX,minY,maxY,rows,rowMin,rowMax});
        }
        comps.sort((a,b)=>b.score-a.score);
        const best=comps[0];
        if(best){
          for(const comp of comps){
            if(comp.score<best.score*.02||faceCandidates.length>=1)break;
            const topEnd=Math.min(comp.maxY,Math.floor(comp.minY+(comp.maxY-comp.minY+1)*.45));
            const rowWidths=[];
            let weightedX=0,total=0;
            for(let y=comp.minY;y<=topEnd;y++){
              if(comp.rows[y]){
                rowWidths.push(comp.rowMax[y]-comp.rowMin[y]+1);
                weightedX+=((comp.rowMin[y]+comp.rowMax[y])/2)*comp.rows[y];
                total+=comp.rows[y];
              }
            }
            const fw=clamp(percentile(rowWidths,.70),Math.max(18,aw*.05),aw*.25);
            const fh=1.32*fw;
            const fx=total?weightedX/total:(comp.minX+comp.maxX)/2;
            const faceTop=comp.minY-.08*fw;
            const candidate={cx:fx,cy:faceTop+fh/2,rx:fw*.53,ry:fh*.54,score:comp.score};
            if(fx<aw*.08||fx>aw*.92)continue;
            const overlaps=faceCandidates.some(f=>
              Math.hypot((f.cx-candidate.cx)/aw,(f.cy-candidate.cy)/ah)<.12);
            if(!overlaps)faceCandidates.push(candidate);
          }
        }
      }

      // Local skin-density windows can separate two faces that touch in one skin component.
      if(!isMonochrome){
        const stride=aw+1,skinIntegral=new Uint32Array((aw+1)*(ah+1));
        for(let y=1;y<=ah;y++){
          let row=0;
          for(let x=1;x<=aw;x++){
            const z=(y-1)*aw+x-1;
            row+=faceSignal[z]?1:0;
            skinIntegral[y*stride+x]=skinIntegral[(y-1)*stride+x]+row;
          }
        }
        const candidates=[];
        for(const fw of [32,42,54]){
          const fh=Math.round(fw*1.32),area=fw*fh;
          for(let top=0;top+fh<=ah*.78;top+=4){
            for(let left=0;left+fw<=aw;left+=4){
              const x2=left+fw,y2=top+fh;
              const count=skinIntegral[y2*stride+x2]-skinIntegral[top*stride+x2]-
                skinIntegral[y2*stride+left]+skinIntegral[top*stride+left];
              const density=count/area;
              if(density<.24||density>.95)continue;
              const quality=clamp(1-Math.abs(density-.50)*1.5,.25,1);
              const cy=top+fh/2;
              const score=count/Math.sqrt(area)*quality*clamp(1-.55*cy/ah,.45,1);
              candidates.push({score,cx:left+fw/2,cy,rx:fw*.53,ry:fh*.54,width:fw,
                left,top,height:fh});
            }
          }
        }
        candidates.sort((a,b)=>b.score-a.score);
        const lowerFace=candidates.find(candidate=>
          candidate.cx<aw*.48&&candidate.cy>ah*.48&&candidate.cy<ah*.78&&candidate.score>=10&&
          faceCandidates.every(f=>Math.hypot(f.cx-candidate.cx,f.cy-candidate.cy)>
            Math.max(f.rx,candidate.rx)*2.5));
        if(lowerFace&&faceCandidates.length<4){
          preferredSecondary=lowerFace;
          faceCandidates.push(lowerFace);
        }
        for(const candidate of candidates){
          if(faceCandidates.length>=4)break;
          if(candidate.score<10)break;
          const separated=faceCandidates.every(f=>
            Math.hypot(f.cx-candidate.cx,f.cy-candidate.cy)>Math.max(f.rx,candidate.rx)*3.2);
          if(separated)faceCandidates.push(candidate);
        }
      }

      // For black-and-white or unusually lit photos, use bright upper-body regions.
      if(!faceCandidates.length){
        const bright=[];
        for(let y=0;y<ah*.70;y++)for(let x=0;x<aw;x++){
          const z=y*aw+x,p=z*4;
          if(!bg[z])bright.push({x,y,L:(px[p]*.299+px[p+1]*.587+px[p+2]*.114)/255});
        }
        const threshold=percentile(bright.map(v=>v.L),isMonochrome ? .62 : .90);
        const hits=bright.filter(v=>v.L>=threshold);
        if(hits.length){
          const xs=hits.map(v=>v.x),ys=hits.map(v=>v.y);
          const fw=clamp(percentile(xs,.95)-percentile(xs,.05),Math.max(24,aw*.08),aw*.42);
          const fh=1.32*fw;
          faceCandidates.push({cx:percentile(xs,.5),cy:percentile(ys,.5)+fh*.18,rx:fw*.53,ry:fh*.54,score:0});
        }else{
          faceCandidates.push({cx:aw*.5,cy:ah*.35,rx:aw*.20,ry:ah*.24,score:0});
        }
      }
      const refineWindowFace=f=>{
        if(f.left===undefined)return f;
        let sx=0,sy=0,count=0;
        for(let y=f.top;y<f.top+f.height;y++)for(let x=f.left;x<f.left+f.width;x++){
          if(faceSignal[y*aw+x]){sx+=x;sy+=y;count++}
        }
        return count?{...f,cx:sx/count,cy:sy/count}:f;
      };
      if(preferredSecondary){
        const primary=faceCandidates.filter(f=>f!==preferredSecondary).reduce((best,candidate)=>
          candidate.score>best.score?candidate:best,faceCandidates[0]);
        const upper=refineWindowFace(primary),lower=refineWindowFace(preferredSecondary);
        // Skin-window centroids sit low on foreheads and cheeks, so recenter the two portrait faces.
        upper.cx+=upper.rx*.8;upper.cy+=upper.ry;
        upper.rx*=1.3;upper.ry*=1.3;
        lower.cx+=lower.rx*.45;lower.cy-=lower.ry*.35;
        lower.rx*=.9;lower.ry*=.9;
        faceCandidates=[upper,lower];
      }else{
        faceCandidates=faceCandidates.map(refineWindowFace);
      }
      faceCandidates.sort((a,b)=>b.score-a.score);
      const faces=faceCandidates.slice(0,2);
      const face=faces[0];

      // Exposure stretch, with a gamma anchored around the face.
      let vals=[];
      for(let i=0;i<aw*ah;i++){
        if(!bg[i]&&px[i*4+3]>=128){
          const p=i*4;
          vals.push((px[p]*.299+px[p+1]*.587+px[p+2]*.114)/255);
        }
      }
      vals.sort((a,b)=>a-b);
      const p02=vals[Math.floor(vals.length*.02)]||0,p985=vals[Math.floor(vals.length*.985)]||1;
      const pointInDetectedFace=(x,y,f)=>
        ((x-f.cx)/f.rx)**2+((y-f.cy)/f.ry)**2<1;
      let faceVals=[];
      for(let y=0;y<ah;y++)for(let x=0;x<aw;x++){
        if(faces.some(f=>pointInDetectedFace(x,y,f))){
          const p=(y*aw+x)*4;
          faceVals.push((px[p]*.299+px[p+1]*.587+px[p+2]*.114)/255);
        }
      }
      faceVals.sort((a,b)=>a-b); let old60=faceVals[Math.floor(faceVals.length*.60)]||.5;
      const gamma=Math.log(.66)/Math.max(.001,Math.log(clamp((clamp(old60,p02,p985)-p02)/(p985-p02||1),.001,.999)));
      for(let i=0;i<aw*ah;i++){
        const p=i*4, oldL=(px[p]*.299+px[p+1]*.587+px[p+2]*.114)/255;
        let stretch=clamp((oldL-p02)/(p985-p02||1),0,1);
        const newL=Math.pow(stretch,gamma)*255;
        const scale=newL/Math.max(1,oldL*255);
        px[p]=clamp(px[p]*scale,0,255);px[p+1]=clamp(px[p+1]*scale,0,255);px[p+2]=clamp(px[p+2]*scale,0,255);
      }
      c.putImageData(data,0,0);

      // Bust and face metadata.
      const bust=new Uint8Array(aw*ah);
      for(let y=0;y<ah;y++) for(let x=0;x<aw;x++){
        const z=y*aw+x, dx=(x-aw*.5)/(aw*.5);
        if(!bg[z] && y<ah*.985-ah*.06*dx*dx) bust[z]=1;
      }
      const droneMask=bust.slice();
      for(let y=0;y<ah;y++)for(let x=0;x<aw;x++){
        const z=y*aw+x;
        const faceHair=faces.some(f=>
          ((x-f.cx)/(f.rx*2.05))**2+((y-f.cy)/(f.ry*1.85))**2<1);
        if(faceHair){droneMask[z]=1;continue}
        if(!bust[z]&&x>=18&&x<aw-18){
          for(let gap=1;gap<=18;gap++){
            if(bust[z-gap]&&bust[z+gap]){droneMask[z]=1;break}
          }
        }
      }
      portrait={canvas:photoCanvas,width:aw,height:ah,subject:bg,bust:droneMask,baseBust:bust,face,faces,skin,droneMode:true};
      welcome.hidden=true;
      rebuildPortrait();
    };
    img.onerror=()=>{portrait=null;welcome.hidden=false};
    img.src=src;
  }

  function inFace(x,y,p) {
    return (p.faces||[p.face]).some(f=>
      ((x-f.cx)/(f.rx*1.06))**2+((y-f.cy)/(f.ry*1.06))**2<1);
  }

  function inFaceContext(x,y,p) {
    return (p.faces||[p.face]).some(f=>
      ((x-f.cx)/(f.rx*2.05))**2+((y-f.cy)/(f.ry*1.85))**2<1);
  }

  function rebuildPortrait() {
    if(!portrait)return;
    const p=portrait, aw=p.width, ah=p.height;
    const room=H*.965-(W>H?H*.14:H*.11);
    const textH=liveName?Math.min(H*.06,W*.1):0, gap=liveName?H*.02:0;
    const scale=Math.min(W*.9/aw,(room-textH-gap)/ah);
    const pw=aw*scale, ph=ah*scale, spare=room-ph-gap-textH;
    const top=W>H?spare-H*.04:spare*.45;
    const px=(W-pw)/2, py=Math.max(H*.025,top);
    p.layout={scale,px,py,pw,ph,textH,gap,pairWidth:Math.min(W*.9,H*.75)};

    const sp=Math.max(5,Math.sqrt(2400/(2400)*1)); // placeholder then exact skin-area term below
    let skinArea=0;
    for(let y=0;y<ah;y++) for(let x=0;x<aw;x++) {
      const z=y*aw+x;
      if(p.droneMode?p.bust[z]:p.bust[z]&&inFaceContext(x,y,p)&&(inFace(x,y,p)||p.skin[z]))skinArea++;
    }
    const spacing=Math.max(2.5,Math.sqrt(skinArea*scale*scale/((p.droneMode?24000:5200)*.62*clamp(pw/900,.6,1))));
    p.layout.sp=spacing;

    const candidates=[], hash=new Map(), rad=Math.max(1,Math.round(spacing/scale*.4));
    const key=(x,y)=>Math.floor(x/(spacing*.62))+","+Math.floor(y/(spacing*.62));
    const add=(x,y,color,kind,force=false)=>{
      let ok=true;
      const sourceX=x/scale,sourceY=y/scale;
      let faceIndex=-1,faceDistance=Infinity;
      for(let i=0;i<p.faces.length;i++){
        const f=p.faces[i];
        const dx=(sourceX-f.cx)/(f.rx*2.05),dy=(sourceY-f.cy)/(f.ry*1.85);
        const distance=dx*dx+dy*dy;
        if(distance<1&&distance<faceDistance){faceIndex=i;faceDistance=distance}
      }
      const kx=Math.floor(x/(spacing*.62)),ky=Math.floor(y/(spacing*.62));
      if(!force){
        for(let oy=-1;oy<=1&&ok;oy++) for(let ox=-1;ox<=1&&ok;ox++){
          const arr=hash.get((kx+ox)+","+ (ky+oy));
          if(arr) for(const q of arr){if(Math.hypot(x-q.x,y-q.y)<spacing*.62){ok=false;break}}
        }
      }
      if(ok){
        candidates.push({x,y,sourceX,sourceY,faceIndex,c:color,kind,alpha:1});
        const k=kx+","+ky;(hash.get(k)||hash.set(k,[]).get(k)).push({x,y});
      }
    };

    // A safer silhouette pass samples directly from image data.
    const imageData=p.canvas.getContext("2d").getImageData(0,0,aw,ah).data;
    candidates.length=0;hash.clear();
    const edgeUsed=new Uint8Array(aw*ah);
    for(let y=1;y<ah-1;y++) for(let x=1;x<aw-1;x++){
      const z=y*aw+x;
      if(p.bust[z]&&inFaceContext(x,y,p)&&
         (!p.bust[z-1]||!p.bust[z+1]||!p.bust[z-aw]||!p.bust[z+aw])){
        if(edgeUsed[z])continue;
        if(rand()<.12) edgeUsed[z]=1;
        const ix=clamp(x-Math.sign(x-aw/2)*rad*2.2,0,aw-1),iy=y;
        const i=(iy*aw+ix)*4;
        add(x*scale,y*scale,[imageData[i],imageData[i+1],imageData[i+2]],"edge");
      }
    }

    // Face and skin fill on an even hex grid.
    const faceBright=[];
    for(let y=0;y<ah;y++) for(let x=0;x<aw;x++){
      if(inFace(x,y,p)){
        const i=(y*aw+x)*4;
        const L=(imageData[i]*.299+imageData[i+1]*.587+imageData[i+2]*.114)/255;
        faceBright.push(L);
      }
    }
    faceBright.sort((a,b)=>a-b);
    const faceL=Math.max(.30,faceBright[Math.floor(faceBright.length*.60)]||.55);

    const integral=new Float64Array((aw+1)*(ah+1));
    for(let y=1;y<=ah;y++){
      let row=0;
      for(let x=1;x<=aw;x++){
        const z=(y-1)*aw+(x-1),i=z*4;
        const L=(imageData[i]*.299+imageData[i+1]*.587+imageData[i+2]*.114)/255;
        row+=L;
        integral[y*(aw+1)+x]=integral[(y-1)*(aw+1)+x]+row;
      }
    }
    const rectSum=(x1,y1,x2,y2)=>{
      x1=clamp(x1,0,aw);x1=Math.floor(x1);x2=clamp(x2,0,aw);x2=Math.ceil(x2);
      y1=clamp(y1,0,ah);y1=Math.floor(y1);y2=clamp(y2,0,ah);y2=Math.ceil(y2);
      const w=aw+1;
      return integral[y2*w+x2]-integral[y1*w+x2]-integral[y2*w+x1]+integral[y1*w+x1];
    };

    const patchRadius=Math.max(1,Math.round(rad));
    const shouldGap=(x,y)=>{
      if(!inFace(x,y,p))return false;
      let dark=0,total=0,brSum=0;
      let lip=true;
      for(let py=y-patchRadius;py<=y+patchRadius;py++) for(let px=x-patchRadius;px<=x+patchRadius;px++){
        if(px<0||px>=aw||py<0||py>=ah)continue;
        const i=(py*aw+px)*4,r=imageData[i],g=imageData[i+1],b=imageData[i+2];
        const L=(r*.299+g*.587+b*.114)/255;
        total++;brSum+=L;
        if(L<faceL*.38)dark++;
        const max=Math.max(r,g,b),min=Math.min(r,g,b),sat=max?((max-min)/max):0;
        let hue=0;
        if(max!==min){
          if(max===r)hue=((g-b)/(max-min)*60+360)%360;
          else if(max===g)hue=(b-r)/(max-min)*60+120;
          else hue=(r-g)/(max-min)*60+240;
        }
        if(!(hue<15||hue>335)||sat<=.3)lip=false;
      }
      if(!total)return true;
      const localW=17,localH=17;
      const localArea=rectSum(x-Math.floor(localW/2),y-Math.floor(localH/2),x+Math.ceil(localW/2),y+Math.ceil(localH/2));
      const cx=clamp(x-Math.floor(localW/2),0,aw),cy=clamp(y-Math.floor(localH/2),0,ah);
      const x2=clamp(x+Math.ceil(localW/2),0,aw),y2=clamp(y+Math.ceil(localH/2),0,ah);
      const area=Math.max(1,(x2-cx)*(y2-cy));
      const localAvg=localArea/area;
      const patchAvg=brSum/total;
      if(lip)return false;
      return dark/total>.30||patchAvg<localAvg*.80||patchAvg<faceL*.60;
    };

    for(let yy=0,r=0;yy<ah;yy+=spacing*.866/scale,r++){
      for(let xx=(r%2?spacing*.5/scale:0);xx<aw;xx+=spacing/scale){
        const x=Math.round(xx),y=Math.round(yy),z=y*aw+x;
        if(!p.bust[z]&&!inFace(x,y,p))continue;
        if(inFace(x,y,p)){
          if(shouldGap(x,y))continue;
          const i=(y*aw+x)*4;
          add(x*scale,y*scale,[imageData[i],imageData[i+1],imageData[i+2]],"face");
        }
      }
    }

    // Add a few brighter feature dots so eyes, nose, brows and smile read at phone size.
    if(!p.droneMode)for(const f of p.faces||[p.face]){
      const feature=(nx,ny,color,kind="feature")=>{
        const x=f.cx+nx*f.rx,y=f.cy+ny*f.ry;
        if(x<0||x>=aw||y<0||y>=ah||!inFace(x,y,p))return;
        add(x*scale,y*scale,color,kind,true);
      };
      for(const side of [-1,1]){
        feature(side*.29,-.34,[255,177,92]);
        feature(side*.29,-.20,[255,245,155],"eye");
      }
      for(const y of [.02,.12])feature(0,y,[255,223,174]);
      for(let i=-1;i<=1;i++){
        const x=i*.18,y=.44-.07*(1-Math.abs(i));
        feature(x,y,[255,105,135]);
      }
    }

    // Hair/clothes line-art using a simple 3x3 luminance gradient.
    const lum=new Float32Array(aw*ah),gx=new Float32Array(aw*ah),grad=[];
    for(let i=0;i<lum.length;i++){const q=i*4;lum[i]=(imageData[q]*.299+imageData[q+1]*.587+imageData[q+2]*.114)/255}
    for(let y=1;y<ah-1;y++)for(let x=1;x<aw-1;x++){
      const z=y*aw+x;
      if(!p.bust[z]||p.skin[z]||!inFaceContext(x,y,p))continue;
      const g=Math.abs(lum[z+1]-lum[z-1])+Math.abs(lum[z+aw]-lum[z-aw]);
      gx[z]=g;grad.push(g);
    }
    grad.sort((a,b)=>b-a);const cut=grad[Math.floor(grad.length*.62)]||0;
    const linePoints=[];
    for(let y=1;y<ah-1;y++)for(let x=1;x<aw-1;x++){
      const z=y*aw+x;
      if(gx[z]>=cut&&p.bust[z]&&!p.skin[z]&&inFaceContext(x,y,p))linePoints.push([gx[z],x,y]);
    }
    linePoints.sort((a,b)=>b[0]-a[0]);
    for(const [,x,y] of linePoints){
      const i=(y*aw+x)*4;
      add(x*scale,y*scale,[imageData[i],imageData[i+1],imageData[i+2]],"line");
    }

    if(p.droneMode){
      candidates.length=0;hash.clear();
      const step=spacing/scale;
      for(let yy=0,row=0;yy<ah;yy+=step*.866,row++){
        for(let xx=(row%2?step*.5:0);xx<aw;xx+=step){
          const x=Math.round(xx),y=Math.round(yy),z=y*aw+x;
          if(!p.bust[z])continue;
          const i=z*4;
          let color=[imageData[i],imageData[i+1],imageData[i+2]];
          if(!p.baseBust[z]){
            for(let gap=1;gap<=18;gap++){
              const left=z-gap,right=z+gap;
              if(p.baseBust[left]&&p.baseBust[right]){
                color=color.map((_,channel)=>(imageData[left*4+channel]+imageData[right*4+channel])/2);
                break;
              }
            }
          }
          add(x*scale,y*scale,color,"photo",true);
        }
      }
    }

    // Tint and fade the drone dots.
    const faceLum=lum[Math.floor(p.face.cy)*aw+Math.floor(p.face.cx)]||.55;
    p.layout.drones=candidates.filter(d=>{
      if(p.droneMode)return true;
      if(p.faces.length===1)return true;
      if(d.faceIndex<0)return false;
      const f=p.faces[d.faceIndex];
      const inFace=((d.sourceX-f.cx)/(f.rx*1.06))**2+((d.sourceY-f.cy)/(f.ry*1.06))**2<1;
      const headHair=(d.kind==="line"||d.kind==="edge")&&d.sourceY<f.cy-f.ry*.65;
      return d.kind==="feature"||inFace||headHair;
    }).map(d=>{
      let [r,g,b]=d.c;
      const sourceLuminance=(r*.299+g*.587+b*.114)/255;
      const photoBrightness=50+205*Math.pow(sourceLuminance,.8);
      const photoScale=photoBrightness/Math.max(1,sourceLuminance*255);
      let c=p.droneMode
        ?[clamp(r*photoScale+55,0,255),clamp(g*photoScale+52,0,255),clamp(b*photoScale+55,0,255)]
        :[r*1.35+30,g*1.35+20,b*1.35+25];
      if(!p.droneMode){
        const mean=(c[0]+c[1]+c[2])/3;
        c=c.map(v=>clamp(v+(v-mean)*1.45,0,255));
        const mx=Math.max(...c);c=c.map(v=>v*255/mx);
      }
      let L=(r*.299+g*.587+b*.114)/255;
      if(!p.droneMode&&(d.kind==="face"||d.kind==="edge")) c=c.map(v=>v*clamp(.5+.7*Math.pow(L,.9),0,1));
      if(d.kind==="line") c=c.map(v=>v*.62+255*.38);
      let x=d.x,y=d.y;
      if(!p.droneMode&&p.faces.length>1&&d.faceIndex>=0){
        const f=p.faces[d.faceIndex];
        const nx=(d.sourceX-f.cx)/(f.rx*2.05);
        const ny=(d.sourceY-f.cy)/(f.ry*1.85);
        const zoom=1.4,pairWidth=p.layout.pairWidth;
        const targetX=W*.5+(d.faceIndex===0?-.23:.23)*pairWidth+nx*pairWidth*.19;
        const targetY=ph*.42+ny*pairWidth*.26;
        x=W*.5+(targetX-W*.5)*zoom-px;
        y=ph*.42+(targetY-ph*.42)*zoom;
      }
      const dotRadius=p.droneMode?Math.max(1.05,spacing*.3):d.kind==="eye"?2.8:d.kind==="feature"?Math.max(2.1,spacing*.34):Math.max(1.2,spacing*.2);
      return {...d,x,y,c:Rgba(c),r:dotRadius};
    });

    p.layout.blockCx=px+pw/2;
    p.layout.blockCy=py+ph*.47;
    p.layout.blockW=pw;p.layout.blockH=ph;
    p.layout.nameY=py+ph+gap;
    p.layout.px=px;p.layout.py=py;p.layout.pw=pw;p.layout.ph=ph;
    assignShowPoints();
    buildNameDots(p.layout);
  }

  function Rgba(c){return [c[0]|0,c[1]|0,c[2]|0]}

  const GLYPHS = {
    O:[[1,0],[3,0],[4,1],[4,5],[3,6],[1,6],[0,5],[0,1],[1,0]],
    P:[[0,6],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3]],
    A:[[0,6],[2,0],[4,6],[null,null],[.7,4],[3.3,4]],
    B:[[0,6],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3],[3,3],[4,4],[4,5],[3,6],[0,6]],
    C:[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5]],
    D:[[0,0],[0,6],[2.5,6],[4,4.5],[4,1.5],[2.5,0],[0,0]],
    E:[[4,0],[0,0],[0,6],[4,6],[null,null],[0,3],[3,3]],
    F:[[4,0],[0,0],[0,6],[null,null],[0,3],[3,3]],
    G:[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,3.5],[2.5,3.5]],
    H:[[0,0],[0,6],[null,null],[4,0],[4,6],[null,null],[0,3],[4,3]],
    I:[[1,0],[3,0],[null,null],[2,0],[2,6],[null,null],[1,6],[3,6]],
    J:[[4,0],[4,5],[3,6],[1,6],[0,5]],
    K:[[0,0],[0,6],[null,null],[4,0],[0,3.5],[null,null],[1.3,2.6],[4,6]],
    L:[[0,0],[0,6],[4,6]],
    M:[[0,6],[0,0],[2,3],[4,0],[4,6]],
    N:[[0,6],[0,0],[4,6],[4,0]],
    Q:[[1,0],[3,0],[4,1],[4,5],[3,6],[1,6],[0,5],[0,1],[1,0],[null,null],[2.5,4.5],[4,6]],
    R:[[0,6],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3],[null,null],[2,3],[4,6]],
    S:[[4,1],[3,0],[1,0],[0,1],[0,2],[1,3],[3,3],[4,4],[4,5],[3,6],[1,6],[0,5]],
    T:[[0,0],[4,0],[null,null],[2,0],[2,6]],
    U:[[0,0],[0,5],[1,6],[3,6],[4,5],[4,0]],
    V:[[0,0],[2,6],[4,0]],
    W:[[0,0],[1,6],[2,3],[3,6],[4,0]],
    X:[[0,0],[4,6],[null,null],[4,0],[0,6]],
    Y:[[0,0],[2,3],[4,0],[null,null],[2,3],[2,6]],
    Z:[[0,0],[4,0],[0,6],[4,6]],
    "0":[[1,0],[3,0],[4,1],[4,5],[3,6],[1,6],[0,5],[0,1],[1,0]],
    "1":[[1,1],[2,0],[2,6],[null,null],[1,6],[3,6]],
    "2":[[0,1],[1,0],[3,0],[4,1],[4,2],[0,6],[4,6]],
    "3":[[0,1],[1,0],[3,0],[4,1],[4,2],[3,3],[1.5,3],[null,null],[3,3],[4,4],[4,5],[3,6],[1,6],[0,5]],
    "4":[[3,6],[3,0],[0,4],[4,4]],
    "5":[[4,0],[0,0],[0,3],[3,3],[4,4],[4,5],[3,6],[0,6]],
    "6":[[4,.5],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3],[0,3]],
    "7":[[0,0],[4,0],[1.5,6]],
    "8":[[1,3],[0,2],[0,1],[1,0],[3,0],[4,1],[4,2],[3,3],[1,3],[0,4],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3]],
    "9":[[4,3],[1,3],[0,2],[0,1],[1,0],[3,0],[4,1],[4,5],[3,6],[1,6]],
    "-":[[1,3],[3,3]],
    "!":[[2,0],[2,4.2],[null,null],[2,6],[2,6]],
    ".":[[2,6],[2,6]],
    "♥":[[2,6],[0,3],[0,1],[1,0],[2,1],[3,0],[4,1],[4,3],[2,6]],
    " ":[]
  };

  function buildNameDots(layout) {
    nameDots=[];
    if(!liveName)return;
    const text=liveName.toUpperCase().slice(0,24),unit=layout.textH/6,step=unit*.78;
    let total=(text.length*5.6-1.6)*unit;
    const maxW=W*.82, scale=total>maxW?maxW/total:1;
    const u=unit*scale, s=step*scale, width=text.length*5.6*u-1.6*u;
    const startX=(W-width)/2,startY=layout.nameY;
    let xCursor=startX;
    for(let ci=0;ci<text.length;ci++){
      const glyph=GLYPHS[text[ci]]||GLYPHS["-"];
      let segments=[];
      let seg=[];
      for(const pt of glyph){
        if(pt[0]===null){segments.push(seg);seg=[]}else seg.push(pt);
      }if(seg.length)segments.push(seg);
      for(const segpts of segments)for(let i=0;i<segpts.length-1;i++){
        const ax=xCursor+segpts[i][0]*u,ay=startY+segpts[i][1]*u;
        const bx=xCursor+segpts[i+1][0]*u,by=startY+segpts[i+1][1]*u;
        const len=Math.hypot(bx-ax,by-ay),n=Math.ceil(len/s);
        for(let j=0;j<=n;j++){
          const t=n?j/n:0,x=ax+(bx-ax)*t,y=ay+(by-ay)*t;
          if(!nameDots.some(p=>Math.hypot(p.x-x,p.y-y)<.7*s))nameDots.push({x,y});
        }
      }
      xCursor+=5.6*u;
    }
  }

  function assignShowPoints() {
    if(!portrait)return;
    const targets=portrait.layout.drones;
    const n=targets.length;
    for(let i=0;i<n;i++){
      const col=i%Math.ceil(Math.sqrt(n)*1.5),row=Math.floor(i/Math.ceil(Math.sqrt(n)*1.5));
      const cols=Math.ceil(W/(H*.04)), c=i%cols,r=Math.floor(i/cols)%10;
      targets[i].launch={x:W*(.06+c/cols*.88),y:H*(.975+r*.0016)};
      targets[i].d=rand()*0.22;
    }
    // Pair sorted portrait bands with Fibonacci sphere points.
    const bands=[];
    const sorted=[...targets].sort((a,b)=>a.y-b.y);
    const bandCount=Math.round(Math.sqrt(n)/1.4)||1;
    for(let b=0;b<bandCount;b++){
      const a=Math.floor(b*n/bandCount),z=Math.floor((b+1)*n/bandCount);
      bands.push(sorted.slice(a,z).sort((p,q)=>p.x-q.x));
    }
    const pairs=targets.map((_,i)=>i).sort((a,b)=>targets[a].y-targets[b].y);
    let index=0;
    for(const band of bands){
      for(let j=0;j<band.length;j++,index++){
        const d=band[j];
        const k=index,npts=n||1;
        const y=1-2*(k+.5)/npts,rr=Math.sqrt(1-y*y),phi=Math.PI*(3-Math.sqrt(5))*k;
        d.sphere={x:Math.cos(phi)*rr,y,z:Math.sin(phi)*rr};
      }
    }
  }

  function drawSky() {
    const g=ctx.createLinearGradient(0,0,0,H);
    g.addColorStop(0,"#010207");g.addColorStop(1,"#0a0b1a");
    ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  }

  function drawPortrait(t,mode=0) {
    if(!portrait)return;
    const l=portrait.layout,sp=l.sp,px=l.px,py=l.py,pw=l.pw,ph=l.ph;
    const cx=l.blockCx,cy=l.blockCy,radius=.4*Math.min(pw,l.ph+(l.textH||0));
    let rotation=2*Math.PI*(smoother(clamp((t-1.5)/6.5,0,1))+smoother(clamp((t-19.6)/6.5,0,1)));

    let globeT=0;
    if(t>=1.2&&t<4.8) globeT=smoother((t-1.2)/2.8);
    else if(t>=4.8&&t<8.3) globeT=1-smoother((t-4.8)/3.5);
    else if(t>=19.3&&t<22.8) globeT=smoother((t-19.3)/3.5);
    else if(t>=22.8&&t<26.2) globeT=1-smoother((t-22.8)/3.4);
    for(const d of l.drones){
      let x,y,alpha=1,br=1;
      if(t<1.2){const li=.5*smoother(clamp((t-d.d*2.5)/.5,0,1));x=d.launch.x;y=d.launch.y;alpha=li}
      else if(t<4.8){
        const q=smoother(clamp((t-1.2)/2.8-d.d/(1-d.d),0,1));
        const g=globePos(d,radius,cx,cy,rotation); x=mix(d.launch.x,g.x,q);y=mix(d.launch.y,g.y,q);alpha=.5+q*.5;br=g.b;
      }else if(t<4.8+0.0001){const g=globePos(d,radius,cx,cy,rotation);x=g.x;y=g.y;alpha=.8;br=g.b}
      else if(t<8.3){
        const g=globePos(d,radius,cx,cy,rotation); const q=smoother(clamp((t-4.8)/3.5-d.d/(1-d.d),0,1));
        x=mix(g.x,px+d.x, q);y=mix(g.y,py+d.y,q);alpha=.8+q*.2;br=mix(g.b,1,q);
      }else if(t<19.3){
        x=px+d.x;y=py+d.y;
        // Breathing around the face bottom.
        const scale=1+.007*Math.sin(2*Math.PI*t/4.8);
        const bx=px+pw/2,by=py+ph*.985;
        x=bx+(x-bx)*scale;y=by+(y-by)*scale+ph*-.003;
        // Hair sway is represented by a gentle weight.
        if(d.kind==="line"){
          const f=(portrait.faces||[portrait.face])[Math.max(0,d.faceIndex)]||portrait.face;
          const dxPhoto=d.sourceX,dyPhoto=d.sourceY;
          const sx=(dxPhoto-f.cx)/(portrait.width/2);
          const w=clamp((dyPhoto-(f.cy-f.ry*1.85))/(f.ry*3.7),0,1);
          x+=w*(3.4*Math.sin(1.1*t-dyPhoto*.011)+Math.sin(2.3*t+dyPhoto*.03))+w*sx*1.1*Math.sin(.55*t-dyPhoto*.0055);
          y+=w*.6*Math.sin(1.1*t-dyPhoto*.011+1.3);
        }
      }else if(t<22.8){
        const q=smoother(clamp((t-19.3)/3.5-d.d/(1-d.d),0,1));
        const g=globePos(d,radius,cx,cy,rotation);
        x=mix(px+d.x,g.x,q);y=mix(py+d.y,g.y,q);alpha=1-q*.2;br=mix(1,g.b,q);
      }else if(t<26.2){
        const g=globePos(d,radius,cx,cy,rotation);const q=smoother(clamp((t-22.8)/3.4-d.d/(1-d.d),0,1));
        x=mix(g.x,d.launch.x,q);y=mix(g.y,d.launch.y,q);alpha=1-q*.5;br=g.b;
      }else{
        x=d.launch.x;y=d.launch.y;alpha=.5*smoother(clamp((27-t)/1,0,1));
      }
      if(t>=26&&t<=27)alpha*=smoother(clamp((27-t)/1,0,1));
      const fade=portrait.droneMode?1:.12+.88*smoother(clamp((portrait.height*.985-d.sourceY)/(portrait.height*.2),0,1));
      ctx.globalAlpha=clamp(alpha*fade,0,1);
      ctx.fillStyle=`rgb(${d.c[0]*br|0},${d.c[1]*br|0},${d.c[2]*br|0})`;
      ctx.beginPath();ctx.arc(x,y,d.r,0,Math.PI*2);ctx.fill();
      const highlight=portrait.droneMode ? .35 : .7;
      ctx.fillStyle=`rgb(${clamp(d.c[0]*br+highlight*(255-d.c[0]*br),0,255)|0},${clamp(d.c[1]*br+highlight*(255-d.c[1]*br),0,255)|0},${clamp(d.c[2]*br+highlight*(255-d.c[2]*br),0,255)|0})`;
      ctx.beginPath();ctx.arc(x,y,d.r*.58,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;

    if(liveName&&nameDots.length){
      ctx.fillStyle="#ffc488";
      for(const n of nameDots){
        ctx.beginPath();ctx.arc(n.x,n.y,Math.max(1.4,sp*.18),0,Math.PI*2);ctx.fill();
      }
    }
  }

  function globePos(d,radius,cx,cy,rotation){
    const s=d.sphere,co=Math.cos(rotation),si=Math.sin(rotation);
    const xr=s.x*co-s.z*si,z=s.x*si+s.z*co,y=s.y;
    const p=1/(1.6-z*.5);
    return{x:cx+xr*radius*1.25*p,y:cy+y*radius*1.25*p,b:.35+.65*(z+1)/2};
  }

  function spawnBurst(x,y,now,kind="normal",silent=false){
    const count=110+Math.floor(rand()*81),speedH=Math.min(W,H);
    const palette=[[0,30],[45,55],[120,160],[190,210],[280,320],[330,350]];
    const [h1,h2]=palette[Math.floor(rand()*palette.length)];
    const sparks=[];
    for(let i=0;i<count;i++){
      const ring=rand()<.30,willow=rand()<.18;
      let ang=rand()*Math.PI*2;
      let speed=speedH*(.20+rand()*.12)*(ring?(.85+rand()*.15):1);
      const life=willow?2.6+rand():1.3+rand()*.9;
      sparks.push({x,y,vx:Math.cos(ang)*speed,vy:Math.sin(ang)*speed,
        hue:willow?40: h1+rand()*(h2-h1),life,max:life,drag:willow?1.6:1.1,willow,
        ring,crackle:0.6+rand()*.4});
    }
    if(silent){
      for(const s of sparks){
        s.life-=.55;
        s.x+=s.vx*.55;
        s.vy+=H*.09*.55;
        s.y+=s.vy*.55;
      }
    }
    bursts.push({x,y,sparks,age:silent?.55:0,flash:silent?.1:1,kind,willow:kind==="willow"});
    if(!silent)scheduleBurstSound(x,y,kind==="willow");
  }

  function launchFirework(t){
    const horizon=H*.965,short=Math.min(W,H);
    let x,y,safe=false;
    for(let tries=0;tries<30;tries++){
      x=W*(.04+rand()* .92);
      y=horizon*(.08+rand()*.72);
      const nearCenter=x>W*.5-lshortRect(W,short)&&x<W*.5+lshortRect(W,short)&&y>H*.25&&y<H*.80;
      const l=portrait&&portrait.droneMode?portrait.layout:null;
      const overPortrait=l&&t>=8.3&&t<19.3&&x>=l.px-12&&x<=l.px+l.pw+12&&
        y>=l.py-12&&y<=l.py+l.ph+l.gap+(l.textH||0)+12;
      if(!nearCenter&&!overPortrait){safe=true;break}
    }
    if(!safe)return;
    const start=H*.97;
    const rocket={x,y:start,tx:x,ty:y,startY:start,age:0,life:.9+rand()*0.6};
    rockets.push(rocket);
    if(soundOn)scheduleLaunchSound(x,rocket.life);
  }
  function lshortRect(W,short){return short*.10}

  function updateAndDrawFireworks(dt,t){
    ctx.save();ctx.globalCompositeOperation="lighter";
    for(let i=rockets.length-1;i>=0;i--){
      const r=rockets[i];r.age+=dt;
      const q=smoother(clamp(r.age/r.life,0,1));
      r.x=r.tx;r.y=mix(r.startY,r.ty,q);
      ctx.strokeStyle="rgba(255,220,180,.8)";ctx.lineWidth=1.8;
      ctx.beginPath();ctx.moveTo(r.x,r.y+18*(1-q));ctx.lineTo(r.x,r.y);ctx.stroke();
      if(r.age>=r.life){rockets.splice(i,1);spawnBurst(r.tx,r.ty,performance.now(),rand()<.18?"willow":"normal")}
    }
    for(let i=bursts.length-1;i>=0;i--){
      const b=bursts[i];b.age+=dt;
      if(b.flash>0){
        b.flash-=dt/.6;
        const rad=shortSide()*0.32*(1-clamp(b.age/.6,0,1));
        const g=ctx.createRadialGradient(b.x,b.y,0,b.x,b.y,rad);
        g.addColorStop(0,`rgba(255,240,200,${.22*clamp(1-b.age/.6,0,1)})`);g.addColorStop(1,"rgba(255,220,160,0)");
        ctx.fillStyle=g;ctx.fillRect(b.x-rad,b.y-rad,rad*2,rad*2);
      }
      for(const s of b.sparks){
        s.life-=dt;if(s.life<=0)continue;
        const drag=Math.pow(s.drag,-dt);
        s.vx*=drag;s.vy=s.vy*drag+H*.09*dt;
        s.x+=s.vx*dt;s.y+=s.vy*dt;
        const max=s.max,frac=s.life/max,alpha=Math.pow(frac,1.5);
        let col=s.willow?`rgba(255,200,120,${alpha})`:`hsla(${s.hue},100%,64%,${alpha*(s.life/max<.4?.6+.4*Math.sin(40*s.life):1)})`;
        ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1.8;
        ctx.beginPath();ctx.moveTo(s.x-s.vx*.07,s.y-s.vy*.07);ctx.lineTo(s.x,s.y);ctx.stroke();
      }
      if(b.sparks.every(s=>s.life<=0))bursts.splice(i,1);
    }
    ctx.restore();
  }
  function shortSide(){return Math.min(W,H)}

  function frame(now){
    const dt=Math.min(.033,(now-lastTime)/1000||.016);lastTime=now;
    let t=saveMode?14:((now-loopStart)/1000)%27;
    phaseTime=t;
    drawSky();
    updateAndDrawFireworks(dt,t);
    ctx.drawImage(skyline,0,0,W,H);
    if(portrait)drawPortrait(t);
    else drawWelcomeFireworks(t,dt);
    requestAnimationFrame(frame);
  }

  function drawWelcomeFireworks(t,dt){
    // Keep the welcome sky active even before a photo is loaded.
  }

  function replay(){loopStart=performance.now();rockets=[];bursts=[]}

  function showControls(){
    controls.style.opacity="1";clearTimeout(controlsTimer);
    controlsTimer=setTimeout(()=>controls.style.opacity=".0",2800);
  }

  function ensureAudio(){
    if(audio)return;
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    const ac=new AC(),master=ac.createGain(),comp=ac.createDynamicsCompressor();
    master.gain.value=.7;comp.threshold.value=-16;comp.ratio.value=6;
    master.connect(comp);comp.connect(ac.destination);
    const noise=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);
    const data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    audio={ac,master,noise};
  }
  function panFor(x){ensureAudio();if(!audio)return null;const p=audio.ac.createStereoPanner();p.pan.value=clamp(x/W*2-1,-1,1);p.connect(audio.master);return p}
  function scheduleLaunchSound(x,life){
    if(!soundOn||!audio)return;
    const ac=audio.ac,pan=panFor(x);if(!pan)return;
    if(rand()<.55){
      const osc=ac.createOscillator(),gain=ac.createGain();
      osc.type="sine";
      osc.frequency.setValueAtTime(700+rand()*300,ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1800+rand()*900,ac.currentTime+life);
      gain.gain.setValueAtTime(.035,ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001,ac.currentTime+life);
      osc.connect(gain);gain.connect(pan);osc.start();osc.stop(ac.currentTime+life);
    }
    const src=ac.createBufferSource(),filter=ac.createBiquadFilter(),gain=ac.createGain();
    src.buffer=audio.noise;filter.type="bandpass";filter.frequency.setValueAtTime(2500,ac.currentTime);filter.frequency.linearRampToValueAtTime(5000,ac.currentTime+life);
    gain.gain.setValueAtTime(.05,ac.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ac.currentTime+life);
    src.connect(filter);filter.connect(gain);gain.connect(pan);src.start();src.stop(ac.currentTime+life);
  }
  function scheduleBurstSound(x,willow){
    if(!soundOn||!audio)return;
    const ac=audio.ac,pan=panFor(x);if(!pan)return;
    const delay=.04+Math.random()*18/1000*10;
    const out=pan;
    let osc=ac.createOscillator(),g=ac.createGain();osc.type="sine";osc.frequency.setValueAtTime(95,ac.currentTime+delay);osc.frequency.exponentialRampToValueAtTime(38,ac.currentTime+delay+.45);g.gain.setValueAtTime(.18,ac.currentTime+delay);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+delay+.45);osc.connect(g);g.connect(out);osc.start(ac.currentTime+delay);osc.stop(ac.currentTime+delay+.46);
    const rumble=ac.createBufferSource(),rumbleFilter=ac.createBiquadFilter(),rumbleGain=ac.createGain();
    rumble.buffer=audio.noise;rumbleFilter.type="lowpass";
    rumbleFilter.frequency.setValueAtTime(1200,ac.currentTime+delay);
    rumbleFilter.frequency.exponentialRampToValueAtTime(160,ac.currentTime+delay+(1.2+rand()*.8));
    rumbleGain.gain.setValueAtTime(.14,ac.currentTime+delay);
    rumbleGain.gain.exponentialRampToValueAtTime(.001,ac.currentTime+delay+2);
    rumble.connect(rumbleFilter);rumbleFilter.connect(rumbleGain);rumbleGain.connect(out);
    rumble.start(ac.currentTime+delay);rumble.stop(ac.currentTime+delay+2);
    const crack=ac.createBufferSource(),crackFilter=ac.createBiquadFilter(),crackGain=ac.createGain();
    crack.buffer=audio.noise;crackFilter.type="highpass";crackFilter.frequency.value=2500;
    crackGain.gain.setValueAtTime(.12,ac.currentTime+delay);crackGain.gain.exponentialRampToValueAtTime(.001,ac.currentTime+delay+.12);
    crack.connect(crackFilter);crackFilter.connect(crackGain);crackGain.connect(out);
    crack.start(ac.currentTime+delay);crack.stop(ac.currentTime+delay+.12);
    if(willow||rand()<.35){
      const count=26+Math.floor(rand()*31);
      for(let i=0;i<count;i++){
        const pop=ac.createBufferSource(),hp=ac.createBiquadFilter(),pg=ac.createGain();
        pop.buffer=audio.noise;hp.type="highpass";hp.frequency.value=3000+rand()*3000;
        const start=ac.currentTime+delay+.8+(willow?rand()*1.4:rand()*1.1);
        const duration=.012+rand()*.020;
        pg.gain.setValueAtTime(.05,start);pg.gain.exponentialRampToValueAtTime(.001,start+duration);
        pop.connect(hp);hp.connect(pg);pg.connect(out);pop.start(start);pop.stop(start+duration);
      }
    }
  }
  function toggleSound(){
    ensureAudio();if(!audio)return;
    soundOn=!soundOn;localStorage.setItem("droneSound",soundOn?"1":"0");
    if(soundOn)audio.ac.resume();
    icon(soundOn);document.getElementById("soundButton").setAttribute("aria-label",soundOn?"Turn sound off":"Turn sound on");
  }

  function saveView(){
    const liveBursts=bursts,liveRockets=rockets;
    saveMode=true;
    drawSky();
    ctx.save();
    if(portrait){
      bursts=[];
      const l=portrait.layout;
      const cx=l.blockCx,cy=l.blockCy;
      const radius=.58*Math.min(l.pw,l.ph);
      for(let i=0;i<6;i++){
        const ang=i*Math.PI*2/6;
        spawnBurst(cx+Math.cos(ang)*radius,cy+Math.sin(ang)*radius,0,i%3===0?"willow":"normal",true);
      }
      updateAndDrawFireworks(.55,14);
    }
    ctx.drawImage(skyline,0,0,W,H);drawPortrait(14);
    ctx.restore();
    const link=document.createElement("a");
    link.download=(liveName||"drone-portrait")+"-drone-show.png";
    link.href=canvas.toDataURL("image/png");link.click();
    bursts=liveBursts;
    rockets=liveRockets;
    saveMode=false;
  }

  function loadFile(file){
    if(!file||!file.type.startsWith("image/"))return;
    const r=new FileReader();r.onload=()=>{photoSrc=r.result;localStorage.setItem("dronePhoto",photoSrc);processPhoto(photoSrc);replay()};
    r.readAsDataURL(file);
  }

  document.getElementById("choosePhoto").addEventListener("click",()=>fileInput.click());
  fileInput.addEventListener("change",()=>loadFile(fileInput.files[0]));
  document.addEventListener("dragover",e=>e.preventDefault());
  document.addEventListener("drop",e=>{e.preventDefault();loadFile(e.dataTransfer.files[0])});
  controls.addEventListener("click",e=>{
    const b=e.target.closest("button");if(!b)return;
    if(b.dataset.action==="photo")fileInput.click();
    if(b.dataset.action==="name"){const v=prompt("Name written in drones (leave empty for none)",liveName);if(v!==null){liveName=v.trim().slice(0,24).toUpperCase();localStorage.setItem("droneName",liveName);if(portrait)rebuildPortrait();nameInput.value=liveName}}
    if(b.dataset.action==="replay")replay();
    if(b.dataset.action==="save")saveView();
    if(b.dataset.action==="sound")toggleSound();
  });
  nameInput.addEventListener("change",()=>{liveName=nameInput.value.trim().slice(0,24).toUpperCase();localStorage.setItem("droneName",liveName);welcome.hidden=true;if(portrait)rebuildPortrait()});
  canvas.addEventListener("click",()=>{if(!saveMode){loopStart=performance.now()-4800;if(!soundOn&&localStorage.getItem("droneSound")==="1")toggleSound()}});
  ["mousemove","mousedown","touchstart","keydown"].forEach(evt=>window.addEventListener(evt,showControls,{passive:true}));
  window.addEventListener("resize",resize);
  window.addEventListener("keydown",e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key.toLowerCase()==="u")fileInput.click();
    if(e.key.toLowerCase()==="n")document.querySelector('[data-action="name"]').click();
    if(e.key.toLowerCase()==="r")replay();
    if(e.key.toLowerCase()==="s")saveView();
    if(e.key.toLowerCase()==="m")toggleSound();
  });

  const nameParam=new URLSearchParams(location.search).get("name");
  const storedName=localStorage.getItem("droneName");
  liveName=(nameParam!==null
    ? nameParam
    : storedName===null||storedName.toUpperCase()==="LOVE"?"Happy Anniversary":storedName
  ).trim().slice(0,24).toUpperCase();
  nameInput.value=liveName;
  soundOn=false;icon(false);
  const urlPhoto=new URLSearchParams(location.search).get("photo");
  photoSrc=urlPhoto||localStorage.getItem("dronePhoto")||window.PHOTO_SRC||"";
  resize();
  if(photoSrc)processPhoto(photoSrc);else welcome.hidden=false;
  showControls();
  setInterval(()=>{
    if(!saveMode&&!portrait){return}
  },1000);
  requestAnimationFrame(frame);

  // Launch fireworks only during the show and preserve live timeline timing.
  let launchAcc=0, nextLaunch=.9+rand()*1.3;
  setInterval(()=>{
    if(!portrait)return;
    const t=((performance.now()-loopStart)/1000)%27;
    if(t>=6&&t<=20){launchAcc+=.05;if(launchAcc>=nextLaunch){launchAcc=0;launchFirework(t);nextLaunch=.9+rand()*1.3;if(rand()<.18)launchFirework(t)}}
  },50);
})();
