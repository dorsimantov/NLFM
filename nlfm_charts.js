"use strict";
// All measured curves come from the Python experiment embedded with this page.
const data = JSON.parse(document.getElementById("data").textContent);
const runs = data.waveforms;
const colors = ["#8bbcff", "#ffc77c", "#63efd0", "#f09ee4"];
const contrast = "#edf1ff";
const select = (input, labels) => {
  labels.forEach((label, i) => input.add(new Option(label, i)));
};
const line = (x, y, color, dash = false) => ({ x, y, color, dash });
const all = (x, getter) => runs.map((w, i) => line(x, getter(w), colors[i]));
const constant = (xs, y, color = contrast) => line(xs, xs.map(() => y), color, true);
const log = a => 20 * Math.log10(Math.max(a, 1e-12));

function legend(node, items) {
  node.replaceChildren(...items.map(([label, color]) => {
    const chip = document.createElement("span");
    chip.textContent = label;
    chip.style.setProperty("--series", color);
    return chip;
  }));
}

function axes(canvas, [xmin, xmax], [ymin, ymax], xlabel, ylabel) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#0d1826";
  ctx.fillRect(0, 0, width, height);
  const left = 55, right = width - 18, top = 18, bottom = height - 43;
  const sx = x => left + (right-left)*(x-xmin)/(xmax-xmin);
  const sy = y => bottom - (bottom-top)*(y-ymin)/(ymax-ymin);
  ctx.font = "12px Segoe UI, sans-serif";
  ctx.strokeStyle = "#29405a";
  ctx.fillStyle = "#c4d4e6";
  function tick(n) {
    return Number(n.toFixed(2)).toString();
  }
  for (let i=0; i<=5; i++) {
    const x=xmin+(xmax-xmin)*i/5, y=ymin+(ymax-ymin)*i/5;
    ctx.beginPath();
    ctx.moveTo(sx(x), top); ctx.lineTo(sx(x), bottom);
    ctx.moveTo(left, sy(y)); ctx.lineTo(right, sy(y)); ctx.stroke();
    ctx.textAlign = "center"; ctx.fillText(tick(x), sx(x), bottom+17);
    ctx.textAlign = "right"; ctx.fillText(tick(y), left-6, sy(y)+4);
  }
  ctx.textAlign="center"; ctx.fillText(xlabel, (left+right)/2, height-7);
  ctx.save(); ctx.translate(12, (top+bottom)/2); ctx.rotate(-Math.PI/2);
  ctx.fillText(ylabel, 0, 0); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.rect(left, top, right-left, bottom-top); ctx.clip();
  return {ctx, sx, sy};
}

function plot(canvas, series, xr, yr, xlabel, ylabel) {
  const {ctx, sx, sy} = axes(canvas, xr, yr, xlabel, ylabel);
  for (const {x, y, color, dash} of series) {
    ctx.strokeStyle=color; ctx.lineWidth=2; ctx.setLineDash(dash ? [5,4] : []);
    ctx.beginPath();
    x.forEach((value, i) => i ? ctx.lineTo(sx(value),sy(y[i])) : ctx.moveTo(sx(value),sy(y[i])));
    ctx.stroke();
  }
  ctx.restore();
}

function heatmap(canvas, waveform) {
  const {ctx,sx,sy} = axes(canvas, [-10,10], [-5,5], "Delay Bτ", "Doppler νT");
  const stops = [[12,25,42],[67,61,128],[38,154,150],[245,235,151]];
  const palette = Array.from({length:51}, (_, n) => {
    const q = n/50*3, k = Math.min(2, Math.floor(q));
    return "rgb("+stops[k].map((v,i) => Math.round(v+(stops[k+1][i]-v)*(q-k))).join(",")+")";
  });
  for (let j=0; j<data.dopplers.length; j++) {
    const y = data.dopplers[j];
    data.lag.forEach((x,i) => {
      if (Math.abs(x)>10.1) return;
      ctx.fillStyle = palette[Math.max(0, Math.min(50,Math.round(waveform.cuts[j][i])+50))];
      ctx.fillRect(sx(x-data.step/2),sy(y+.05),sx(data.step)-sx(0)+.5,sy(0)-sy(.1)+.5);
    });
  }
  ctx.restore();
}

const widgets = [...document.querySelectorAll("[data-plot]")];
for (const widget of widgets) {
  const wf = widget.querySelector(".waveform");
  const sweep = widget.querySelector(".sweep");
  const kind = widget.querySelector(".kind");
  if (wf) select(wf, runs.map(w => w.name));
  if (kind) select(kind, ["Amplitude ripple", "Phase ripple"]);
  if (widget.dataset.plot === "heat") wf.value = 2;
  widget.addEventListener("input", () => render(widget));
  widget.querySelector(".play")?.addEventListener("click", event => {
    const button = event.currentTarget;
    if (widget.timer) { clearInterval(widget.timer); widget.timer = null; button.textContent = "Animate sweep"; return; }
    button.textContent = "Pause";
    widget.timer = setInterval(() => {
      if (widget.closest("[hidden]")) { button.click(); return; }
      sweep.value = +sweep.value >= +sweep.max ? sweep.min : +sweep.value+1;
      render(widget);
    }, 40);
  });
}

function render(widget) {
  if (widget.closest("[hidden]")) return;
  const canvas = widget.querySelector("canvas");
  const key = widget.querySelector(".key");
  const readout = widget.querySelector("output");
  const value = +widget.querySelector(".sweep")?.value;
  const wIndex = +widget.querySelector(".waveform")?.value;
  const phase = +(widget.querySelector(".phase")?.value ?? 0);
  const ratio = +(widget.querySelector(".ratio")?.value ?? -25);
  const w = runs[wIndex];
  const waveKey = runs.map((wave,i) => [wave.name, colors[i]]);
  legend(key, waveKey);
  switch (widget.dataset.plot) {
    case "laws": {
      const options = [0,2,3];
      const lines = options.map(i => line(data.u,runs[i].law,colors[i]));
      if (Number.isFinite(value)) {
        const i=Math.round(value/100*(data.u.length-1));
        lines.push(line([data.u[i],data.u[i]],[-.5,.5],contrast,true));
        readout.textContent = "t/T = "+data.u[i].toFixed(2)+" · f/B = "+
           options.map(j => runs[j].law[i].toFixed(2)).join(" / ");
      }
      legend(key, options.map(i => waveKey[i]));
      plot(canvas, lines, [-.5,.5],[-.5,.5],"Time t/T","Frequency f/B"); break;
    }
    case "spectrum": {
      const desired = data.frequency.map(f => Math.abs(f)<=.5 ?
           10*Math.log10(.54+.46*Math.cos(2*Math.PI*f)) : -70);
      legend(key, [waveKey[0],waveKey[2],waveKey[3],["Hamming power target",contrast]]);
      plot(canvas, [0,2,3].map(i => line(data.frequency,runs[i].spectrum,colors[i]))
        .concat(line(data.frequency,desired,contrast,true)),
        [-.625,.625],[-50,0],"Frequency f/B","Transmit power (dB)"); break;
    }
    case "compression":
      plot(canvas, all(data.lag, r => r.cuts[50]),
        [-7.5,7.5],[-60,0],"Delay Bτ","Gain (dB)"); break;
    case "heat":
      legend(key,[["−50 dB", "#243751"],["−25 dB","#486b8c"],["0 dB","#f5eb97"]]);
      heatmap(canvas,w); break;
    case "doppler": {
      const i = Number.isFinite(value) ? value : 77;
      plot(canvas, all(data.lag,r => r.cuts[i]),[-12, 8],[-60,0],"Delay Bτ","Gain (dB)");
      readout.textContent = "νT = "+data.dopplers[i].toFixed(1)+" · Peak bias Bτ: "+
        runs.map(row => row.doppler[i].bias.toFixed(2)).join(" / ");
      break;
    }
    case "doppler-metrics":
      plot(canvas, all(data.dopplers,r=>r.doppler.map(m=>m.pslr)),
           [-5,5],[-50,0],"Doppler νT","PSLR (dB)"); break;
    case "errors": {
      const mode = +widget.querySelector(".kind").value ? "phase" : "amplitude";
      const metric = widget.querySelector(".metric").value;
      const lines = all(data.strengths, r => r.errors[mode].map(m => m[metric][1]));
      if (w) for (const percentile of [0,2]) {
        lines.push(line(data.strengths,w.errors[mode].map(m=>m[metric][percentile]),colors[wIndex],true));
      }
      plot(canvas, lines, [0,.2], metric === "loss" ? [0,2] : [-50,0],
           mode === "phase" ? "Peak phase ripple (rad)" : "Peak fractional amplitude ripple",
           ({loss:"Peak loss (dB)",pslr:"PSLR (dB)",islr:"ISLR (dB)"})[metric]); break;
    }
    case "targets": {
      const shift = Math.round(3.25/data.step);
      const amplitude = 10**(ratio/20);
      const a = amplitude*Math.cos(phase*Math.PI/180), b = amplitude*Math.sin(phase*Math.PI/180);
      const y = w.response_real.map((v,i) => {
        const re=w.response_real[i-shift] ?? 0, im=w.response_imag[i-shift] ?? 0;
        return log(Math.hypot(v+a*re-b*im,w.response_imag[i]+a*im+b*re));
      });
      legend(key, [["Combined response",colors[wIndex]],["Strong echo alone",contrast],["Weak truth / gate floor","#fb99ae"]]);
      plot(canvas,[line(data.lag,y,colors[wIndex]),line(data.lag,w.cuts[50],contrast,true),
        line([3.25,3.25],[-65,0],"#fb99ae",true),
        line([2.75,3.75],[w.targets.strong_floor,w.targets.strong_floor],"#fb99ae")],
        [-2,6],[-65,0],"Delay Bτ","Gain (dB)");
      readout.textContent = "Weak / strong "+ratio+" dB · Relative phase "+phase+"°";
      break;
    }
    case "thresholds": {
      const x=runs[0].targets.ratios;
      plot(canvas, all(x,r=>r.targets.fraction).concat(constant(x,.9)),
        [-55,0],[0,1],"Weak / strong (dB)","Fraction passing"); break;
    }
  }
}

const slides = [...document.querySelectorAll(".slide")];
if (slides.length) {
  let index = 0;
  const jump=document.getElementById("jump");
  select(jump,slides.map(node=>node.querySelector("h1,h2").textContent));
  let previous=document.getElementById("prev"), next=document.getElementById("next");
  function show(i) {
    index = Math.min(slides.length-1,Math.max(0,i));
    slides.forEach((slide,j)=> {slide.hidden=j!==index;});
    jump.value=index;
    previous.disabled=index===0; next.disabled=index===slides.length-1;
    document.querySelector("progress").max=slides.length;
    document.querySelector("progress").value=index+1;
    document.getElementById("counter").textContent=(index+1)+" / "+slides.length;
    widgets.forEach(render);
  }
  previous.onclick=()=>show(index-1);
  next.onclick=()=>show(index+1);
  jump.onchange=()=>show(+jump.value);
  window.addEventListener("keydown",event=>{
    if (event.target.matches("input,select,button,a")) return;
    if (event.key==="ArrowLeft") show(index-1);
    if (event.key==="ArrowRight") show(index+1);
  });
  show(0);
}
widgets.forEach(render);
window.addEventListener("resize",()=>widgets.forEach(render));
window.addEventListener("beforeprint",()=>widgets.forEach(render));

