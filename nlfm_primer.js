"use strict";
// These diagrams teach one mechanism at a time. The two-reflector plot
// reuses the simulated LFM point response and omits coherent interference.
(() => {
  const radar = "#8bbcff", echo = "#63efd0", other = "#ffc77c";
  const grid = (start, end, n=301) => Array.from({length:n}, (_,i)=>start+(end-start)*i/(n-1));
  const banner = (canvas) => {
    const w=canvas.clientWidth, h=canvas.clientHeight, d=window.devicePixelRatio||1;
    canvas.width=Math.round(w*d); canvas.height=Math.round(h*d);
    const c=canvas.getContext("2d");
    c.scale(d,d); c.fillStyle="#0d1826"; c.fillRect(0,0,w,h);
    c.font="14px Segoe UI, sans-serif"; c.textAlign="center";
    return {w,h,c};
  };
  function travel(canvas, range, fraction) {
    const {w,h,c}=banner(canvas);
    const x0=48, right=w-40, x1=x0+(right-x0)*range/160;
    const y=h*.53, t=fraction*1.2e-6, distance=t*299792458;
    c.strokeStyle="#587493"; c.lineWidth=2;
    c.beginPath(); c.moveTo(x0,y); c.lineTo(x1,y); c.stroke();
    for (const [x,color,title] of [[x0,radar,"Radar"],[x1,echo,"Reflector"]]) {
      c.fillStyle=color; c.fillRect(x-5,y-5,10,10); c.fillText(title,x,y+35);
    }
    if(distance<=2*range) {
      const outgoing=distance<=range;
      const x=x0+(x1-x0)*(outgoing?distance:2*range-distance)/range;
      c.fillStyle=other; c.beginPath(); c.arc(x,y,7,0,Math.PI*2); c.fill();
      c.fillText(outgoing?"Outgoing pulse →":"← Returning echo",w/2,y-42);
    } else {
      c.fillStyle=other; c.fillText("Echo received",w/2,y-42);
    }
    c.fillStyle="#c4d4e6"; c.fillText(range+" m one way", (x0+x1)/2,y+66);
  }

  function chirp(canvas, trial) {
    // A small time-frequency sketch clarifies alignment before the code's
    // full complex-valued cross-correlation is introduced.
    const received=.75, duration=2;
    const chirpLine=(start,color,dash=false)=>line([start,start+duration],[-10,10],color,dash);
    plot(canvas,[chirpLine(received,echo),chirpLine(trial,radar,true),
       line([received,received],[-12,12],echo,true),line([trial,trial],[-12,12],radar,true)],
       [-.5,3.5],[-12,12],"Time (schematic units)","Offset (MHz)");
  }

  function resolution(canvas, separation, bandwidth) {
    const xs=grid(-20,30,701);
    const row=runs[0].cuts[50];
    const spacing=data.step;
    // Frequency-bandwidth scaling of the reference curve for demonstration.
    // The reference was simulated at 20 MHz; these are not new simulations.
    function power(delta) {
      const k=(delta*2*bandwidth*1e6/299792458-data.lag[0])/spacing;
      const i=Math.floor(k);
      if(i<0 || i>=row.length-1) return 0;
      const p=10**(row[i]/10), q=10**(row[i+1]/10);
      return p+(q-p)*(k-i);
    }
    const first=xs.map(power), second=xs.map(x=>power(x-separation));
    const sum=first.map((a,i)=>a+second[i]);
    plot(canvas,[line([0,0],[0,2],radar,true),line([separation,separation],[0,2],echo,true),
       line(xs,first,radar,true),line(xs,second,echo,true),line(xs,sum,other)],
       [-20,30],[0,2],"Range relative to first reflector (m)","Relative power");
  }

  function motion(canvas, cycles) {
    const xs=grid(0,1);
    // Removing the nominal chirp leaves a stationary phase for an echo
    // with no Doppler and a linear extra phase under a constant shift.
    plot(canvas,[constant(xs,0,radar),line(xs,xs.map(t=>t*cycles),echo)],
        [0,1],[-3,3],"Time through pulse (t/T)","Extra phase (cycles)");
  }

  const widgets=[...document.querySelectorAll("[data-primer]")];
  for(const widget of widgets) {
    const canvas=widget.querySelector("canvas"), out=widget.querySelector("output");
    const inputs=[...widget.querySelectorAll("input")];
    const button=widget.querySelector("button");
    const slide=widget.closest(".slide");
    let animation=0;
    function draw() {
      if(slide.hidden) return;
      const [a,b]=inputs.map(input=>Number(input.value));
      switch(widget.dataset.primer) {
        case "travel":
          travel(canvas,a,b/100);
          out.textContent="Time since transmit: "+(b*.012).toFixed(2)+" µs · Echo arrival: "+(2*a/299792458*1e6).toFixed(2)+" µs";
          break;
        case "chirp":
          chirp(canvas,a);
          out.textContent="Trial start: "+a.toFixed(2)+" · Echo start: 0.75 · "+(a===.75?"Aligned":"Slide the template toward the echo");
          break;
        case "resolution":
          resolution(canvas,a,b);
          out.textContent="Reflectors: "+a.toFixed(1)+" m apart · 1/B = "+(1000/b).toFixed(0)+" ns · c/(2B) = "+(299792458/(2*b*1e6)).toFixed(1)+" m";
          break;
        case "motion":
          motion(canvas,a);
          out.textContent="Frequency shift: "+(a*50).toFixed(0)+" kHz · Extra phase by end of pulse: "+a.toFixed(1)+" cycles";
          break;
      }
    }
    widget.addEventListener("input",draw);
    if(button) button.addEventListener("click",()=>{
      cancelAnimationFrame(animation);
      const start=performance.now();
      function frame(now) {
        if(slide.hidden) return;
        inputs[1].value=Math.min(100,Math.round((now-start)/25));
        draw();
        if(+inputs[1].value<100) animation=requestAnimationFrame(frame);
      }
      animation=requestAnimationFrame(frame);
    });
    new MutationObserver(draw).observe(slide,{attributes:true,attributeFilter:["hidden"]});
    window.addEventListener("resize", draw);
    draw();
  }
})();

