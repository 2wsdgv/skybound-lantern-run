// Skybound: Lantern Run — renderer.
// A hand-rolled software 3D pipeline on a 2D canvas: heightfield island
// terrain with painter-sorted quads, a chase camera and a cockpit view,
// lit instruments and a full HUD. No images, no libraries — every pixel
// is drawn from the world data in world.js.
(function (global) {
  'use strict';
  const World = global.SkyWorld;
  const Logic = global.SkyLogic;

  const SUN = { x: -0.72, y: 0.30, z: 0.24 }; // low in the west, golden hour
  const FOG = [214, 163, 130];
  const clamp = Logic.clamp;

  function mix(a, b, t) { return a + (b - a) * t; }
  function rgb(c) { return 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')'; }
  function fogged(c, dist) {
    const t = clamp((dist - 850) / 2900, 0, 0.9);
    return rgb([mix(c[0], FOG[0], t), mix(c[1], FOG[1], t), mix(c[2], FOG[2], t)]);
  }
  function shade(c, f) { return [c[0] * f, c[1] * f, c[2] * f]; }

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const scenery = World.buildScenery();
    const particles = [];
    let W = 1280, H = 800, focal = 760;
    let cam = null;          // smoothed camera {x,y,z,heading,pitch,roll}
    let propAngle = 0;
    const buttons = [];

    function resize() {
      const dpr = Math.min(1.6, global.devicePixelRatio || 1);
      W = global.innerWidth; H = global.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      focal = H * 0.98;
    }
    resize();
    global.addEventListener('resize', resize);

    // ---- camera + projection -------------------------------------------
    let basis = null;
    function setCamera(c) {
      cam = c;
      const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
      const f = { x: Math.sin(c.heading) * cp, y: sp, z: Math.cos(c.heading) * cp };
      const r0 = { x: Math.cos(c.heading), y: 0, z: -Math.sin(c.heading) };
      const u0 = { x: -sp * Math.sin(c.heading), y: cp, z: -sp * Math.cos(c.heading) };
      const cr = Math.cos(c.roll), sr = Math.sin(c.roll);
      basis = {
        f,
        r: { x: r0.x * cr - u0.x * sr, y: r0.y * cr - u0.y * sr, z: r0.z * cr - u0.z * sr },
        u: { x: u0.x * cr + r0.x * sr, y: u0.y * cr + r0.y * sr, z: u0.z * cr + r0.z * sr },
      };
    }
    function toCam(x, y, z) {
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      return {
        x: dx * basis.r.x + dy * basis.r.y + dz * basis.r.z,
        y: dx * basis.u.x + dy * basis.u.y + dz * basis.u.z,
        z: dx * basis.f.x + dy * basis.f.y + dz * basis.f.z,
      };
    }
    function projectCam(p) {
      return { x: W / 2 + (p.x / p.z) * focal, y: H / 2 - (p.y / p.z) * focal, z: p.z };
    }
    function project(x, y, z) {
      const p = toCam(x, y, z);
      if (p.z < 1.2) return null;
      return projectCam(p);
    }
    // Sutherland–Hodgman clip against the near plane, in camera space.
    function clipNear(pts) {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const aIn = a.z >= 1.6, bIn = b.z >= 1.6;
        if (aIn) out.push(a);
        if (aIn !== bIn) {
          const t = (1.6 - a.z) / (b.z - a.z);
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: 1.6 });
        }
      }
      return out;
    }
    function poly3(points, fill, stroke, lineWidth) {
      const clipped = clipNear(points.map(p => toCam(p[0], p[1], p[2])));
      if (clipped.length < 3) return false;
      ctx.beginPath();
      clipped.forEach((p, i) => {
        const s = projectCam(p);
        if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
      });
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 1; ctx.stroke(); }
      return true;
    }
    function line3(a, b, stroke, width) {
      const pa = project(a[0], a[1], a[2]), pb = project(b[0], b[1], b[2]);
      if (!pa || !pb) return;
      ctx.strokeStyle = stroke; ctx.lineWidth = width || 1;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }

    // ---- sky, sun, sea ---------------------------------------------------
    function drawSky(state, time) {
      const altT = clamp(state.y / 1400, 0, 1);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, altT > 0.4 ? '#16264e' : '#1d2f5e');
      g.addColorStop(0.42, '#40639b');
      g.addColorStop(0.60, '#a87a68');
      g.addColorStop(0.70, '#e8a05e');
      g.addColorStop(0.78, '#c98a63');
      g.addColorStop(1, '#7d5a48');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // Sun disc + halo, fixed in the west.
      const sunP = project(cam.x + SUN.x * 9000, cam.y + SUN.y * 9000, cam.z + SUN.z * 9000);
      if (sunP) {
        const halo = ctx.createRadialGradient(sunP.x, sunP.y, 4, sunP.x, sunP.y, H * 0.42);
        halo.addColorStop(0, 'rgba(255,214,150,0.85)');
        halo.addColorStop(0.18, 'rgba(255,170,95,0.38)');
        halo.addColorStop(1, 'rgba(255,150,80,0)');
        ctx.fillStyle = halo;
        ctx.fillRect(sunP.x - H * 0.42, sunP.y - H * 0.42, H * 0.84, H * 0.84);
        ctx.fillStyle = '#ffe9bd';
        ctx.beginPath(); ctx.arc(sunP.x, sunP.y, H * 0.035, 0, 7); ctx.fill();
      }
      // Early stars up high.
      if (altT > 0.25) {
        ctx.fillStyle = 'rgba(255,255,255,' + (altT * 0.5) + ')';
        for (let i = 0; i < 70; i++) {
          const sx = ((i * 137.5) % W), sy = ((i * 89.3) % (H * 0.3));
          ctx.fillRect(sx, sy, 1.6, 1.6);
        }
      }
    }

    function drawSea(time) {
      const R = 16000;
      const g = ctx.createLinearGradient(0, H * 0.42, 0, H);
      g.addColorStop(0, '#c99a78');
      g.addColorStop(0.14, '#7d97a4');
      g.addColorStop(0.45, '#3d718e');
      g.addColorStop(1, '#1f4e6b');
      poly3([
        [cam.x - R, 0, cam.z - R], [cam.x + R, 0, cam.z - R],
        [cam.x + R, 0, cam.z + R], [cam.x - R, 0, cam.z + R],
      ], g);
      // Sun glitter: short bright dashes on a drifting lattice.
      ctx.strokeStyle = 'rgba(255,205,140,0.35)';
      ctx.lineWidth = 1.4;
      const step = 90, span = 7;
      const gx = Math.round(cam.x / step), gz = Math.round(cam.z / step);
      ctx.beginPath();
      for (let i = -span; i <= span; i++) {
        for (let j = -span; j <= span; j++) {
          const x = (gx + i) * step + Math.sin(time * 1.3 + i * 7 + j * 3) * 9;
          const z = (gz + j) * step;
          if (World.terrainHeight(x, z) > 1) continue;
          const p = project(x, 0.4, z);
          if (!p || p.z > 1500) continue;
          const w = clamp(2600 / p.z, 2, 26);
          ctx.moveTo(p.x - w / 2, p.y); ctx.lineTo(p.x + w / 2, p.y);
        }
      }
      ctx.stroke();
    }

    // ---- terrain ---------------------------------------------------------
    function terrainColour(h, slope, checker, vary) {
      let c;
      if (h < 1.5) c = [52, 108, 132];                       // shallows
      else if (h < 5) c = [228, 199, 140];                   // beach
      else if (h < 30) c = checker ? [116, 168, 80] : [106, 160, 76];
      else if (h < 85) c = checker ? [128, 178, 86] : [100, 156, 72]; // fields
      else if (h < 175) c = checker ? [76, 136, 68] : [66, 128, 64];  // pasture/forest
      else if (h < 300) c = [64, 112, 64];
      else if (h < 430) c = slope > 0.5 ? [140, 124, 116] : [88, 110, 76];
      else c = [244, 240, 232];                              // snowcap
      if (slope > 0.85 && h >= 30 && h < 430) c = [132, 116, 106]; // bare rock faces
      const f = 0.94 + vary * 0.12;
      return [c[0] * f, c[1] * f, c[2] * f];
    }

    function drawTerrain() {
      const N = 54, spacing = 66;
      const cx = Math.round(cam.x / spacing) * spacing;
      const cz = Math.round(cam.z / spacing) * spacing;
      const heights = [];
      for (let j = 0; j <= N; j++) {
        heights.push([]);
        for (let i = 0; i <= N; i++) {
          heights[j].push(World.terrainHeight(
            cx + (i - N / 2) * spacing, cz + (j - N / 2) * spacing));
        }
      }
      const quads = [];
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const x0 = cx + (i - N / 2) * spacing, z0 = cz + (j - N / 2) * spacing;
          const h00 = heights[j][i], h10 = heights[j][i + 1];
          const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
          const hAvg = (h00 + h10 + h01 + h11) / 4;
          if (hAvg < -3 && Math.max(h00, h10, h01, h11) < 0.5) continue; // open sea
          const mx = x0 + spacing / 2, mz = z0 + spacing / 2;
          const dist = Math.hypot(mx - cam.x, mz - cam.z);
          quads.push({ i, j, x0, z0, h00, h10, h01, h11, hAvg, dist });
        }
      }
      quads.sort((a, b) => b.dist - a.dist);
      for (const q of quads) {
        const dhdx = ((q.h10 + q.h11) - (q.h00 + q.h01)) / (2 * spacing);
        const dhdz = ((q.h01 + q.h11) - (q.h00 + q.h10)) / (2 * spacing);
        const slope = Math.hypot(dhdx, dhdz);
        const inv = 1 / Math.hypot(dhdx, 1, dhdz);
        const lit = clamp((-dhdx * SUN.x + SUN.y - dhdz * SUN.z) * inv, 0, 1);
        const fieldBlock = (Math.floor(q.i / 3) + Math.floor(q.j / 3)) % 2 === 0;
        const vary = ((q.i * 73 + q.j * 149) % 17) / 17;
        const base = terrainColour(q.hAvg, slope, fieldBlock, vary);
        const col = fogged(shade(base, 0.62 + lit * 0.55), q.dist);
        poly3([
          [q.x0, q.h00, q.z0], [q.x0 + spacing, q.h10, q.z0],
          [q.x0 + spacing, q.h11, q.z0 + spacing], [q.x0, q.h01, q.z0 + spacing],
        ], col);
      }
    }

    // ---- airfield --------------------------------------------------------
    function box(x, y, z, w, h, d, rot, colours) {
      // Axis-aligned-ish box (rot about y) drawn as 3 visible faces.
      const c = Math.cos(rot || 0), s = Math.sin(rot || 0);
      const corner = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
      const faces = [
        { pts: [[-w/2,0,-d/2],[w/2,0,-d/2],[w/2,h,-d/2],[-w/2,h,-d/2]], col: colours[0] },
        { pts: [[w/2,0,-d/2],[w/2,0,d/2],[w/2,h,d/2],[w/2,h,-d/2]], col: colours[1] },
        { pts: [[-w/2,0,d/2],[-w/2,0,-d/2],[-w/2,h,-d/2],[-w/2,h,d/2]], col: colours[1] },
        { pts: [[w/2,0,d/2],[-w/2,0,d/2],[-w/2,h,d/2],[w/2,h,d/2]], col: colours[0] },
        { pts: [[-w/2,h,-d/2],[w/2,h,-d/2],[w/2,h,d/2],[-w/2,h,d/2]], col: colours[2] },
      ];
      const dist = Math.hypot(x - cam.x, z - cam.z);
      for (const f of faces) {
        poly3(f.pts.map(p => corner(p[0], p[1], p[2])), fogged(f.col, dist));
      }
      return corner;
    }

    function drawRunway(state, time) {
      const R = World.RUNWAY, y = R.elevation + 0.35;
      const hw = R.width / 2, hl = R.length / 2;
      poly3([[-hw, y, -hl], [hw, y, -hl], [hw, y, hl], [-hw, y, hl]], '#343a44');
      poly3([[-hw - 7, y - 0.1, -hl - 26], [hw + 7, y - 0.1, -hl - 26],
             [hw + 7, y - 0.1, hl + 26], [-hw - 7, y - 0.1, hl + 26]],
            'rgba(60,64,72,0.55)');
      // Edge stripes and centreline dashes.
      for (const sx of [-1, 1]) {
        poly3([[sx * (hw - 2.4), y + 0.06, -hl], [sx * (hw - 0.8), y + 0.06, -hl],
               [sx * (hw - 0.8), y + 0.06, hl], [sx * (hw - 2.4), y + 0.06, hl]], '#e8e4da');
      }
      for (let z = -hl + 90; z < hl - 70; z += 64) {
        poly3([[-1.1, y + 0.06, z], [1.1, y + 0.06, z],
               [1.1, y + 0.06, z + 34], [-1.1, y + 0.06, z + 34]], '#f4f1e6');
      }
      // Threshold piano keys at both ends.
      for (const end of [-1, 1]) {
        for (let i = -3; i <= 3; i++) {
          if (i === 0) continue;
          const x = i * 5.6, z0 = end * (hl - 46), z1 = end * (hl - 8);
          poly3([[x - 1.7, y + 0.06, z0], [x + 1.7, y + 0.06, z0],
                 [x + 1.7, y + 0.06, z1], [x - 1.7, y + 0.06, z1]], '#f4f1e6');
        }
      }
      // Runway numbers, painted flat.
      for (const [label, z, flip] of [['36', -hl + 118, 1], ['18', hl - 118, -1]]) {
        const p = project(0, y + 0.2, z);
        if (p && p.z < 900) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.scale(1, 0.42 * flip);
          ctx.fillStyle = 'rgba(244,241,230,0.92)';
          ctx.font = '700 ' + clamp(15000 / p.z, 8, 64) + 'px Arial';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(label, 0, 0);
          ctx.restore();
        }
      }
      // Edge lights, approach lights and PAPI.
      const glow = (x, yy, z, colour, r) => {
        const p = project(x, yy, z);
        if (!p) return;
        const rad = clamp(r * 300 / p.z, 1.2, 7);
        ctx.fillStyle = colour;
        ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, 7); ctx.fill();
      };
      for (let z = -hl; z <= hl; z += 82) {
        glow(-hw - 3, y + 1, z, '#ffd98a', 1.6);
        glow(hw + 3, y + 1, z, '#ffd98a', 1.6);
      }
      for (let i = 1; i <= 6; i++) {
        glow(0, y + 1, -hl - i * 44, '#fff3c4', 2.0);
        glow(-9, y + 1, -hl - i * 44, '#ffe9a8', 1.2);
        glow(9, y + 1, -hl - i * 44, '#ffe9a8', 1.2);
      }
      const glide = state ? (state.y - R.elevation) / Math.max(60, -(state.z + hl)) : 0.09;
      for (let i = 0; i < 4; i++) {
        glow(-hw - 16 - i * 7, y + 1.4, -hl + 190, glide * 57 > 3.4 - i * 0.45 ? '#ffffff' : '#ff5347', 2.2);
      }
      // Hangars, tower and windsock west/east of the strip.
      box(-150, R.elevation, -260, 74, 20, 52, 0.06, [[176, 92, 66], [146, 74, 54], [96, 70, 64]]);
      box(-150, R.elevation, -140, 74, 20, 52, -0.04, [[188, 160, 120], [160, 134, 98], [110, 88, 70]]);
      box(120, R.elevation, -330, 20, 44, 20, 0, [[226, 218, 200], [198, 188, 168], [70, 76, 88]]);
      box(120, R.elevation + 44, -330, 26, 9, 26, 0, [[255, 196, 110], [255, 180, 92], [50, 56, 68]]);
      const sockBase = [86, R.elevation, -60];
      line3(sockBase, [86, R.elevation + 13, -60], '#d8d4c8', 2);
      const flap = Math.sin(time * 5) * 1.6;
      poly3([[86, R.elevation + 13, -60], [86 + 11, R.elevation + 12 + flap, -60],
             [86 + 11, R.elevation + 10.4 + flap, -60], [86, R.elevation + 11, -60]], '#ff7a33');
    }

    // ---- scenery ---------------------------------------------------------
    function drawScenery(state, time) {
      const items = [];
      for (const t of scenery.trees) {
        const d = Math.hypot(t.x - cam.x, t.z - cam.z);
        if (d < 1250) items.push({ d, kind: 'tree', o: t });
      }
      for (const h of scenery.houses) {
        const d = Math.hypot(h.x - cam.x, h.z - cam.z);
        if (d < 2600) items.push({ d, kind: 'house', o: h });
      }
      for (const t of scenery.turbines) {
        items.push({ d: Math.hypot(t.x - cam.x, t.z - cam.z), kind: 'turbine', o: t });
      }
      for (const b of scenery.boats) {
        const bx = b.x + Math.sin(b.heading) * ((time * b.speed) % 240 - 120);
        const bz = b.z + Math.cos(b.heading) * ((time * b.speed) % 240 - 120);
        items.push({ d: Math.hypot(bx - cam.x, bz - cam.z), kind: 'boat', o: b, bx, bz });
      }
      const lh = scenery.lighthouse;
      items.push({ d: Math.hypot(lh.x - cam.x, lh.z - cam.z), kind: 'lighthouse', o: lh });
      items.sort((a, b) => b.d - a.d);

      for (const item of items) {
        const o = item.o;
        if (item.kind === 'tree') {
          const p = project(o.x, o.h, o.z);
          if (!p) continue;
          const s = clamp(focal * 19 * o.s / p.z, 1.5, 72);
          ctx.fillStyle = fogged(o.hue > 0.5 ? [44, 96, 52] : [58, 116, 56], item.d);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - s);
          ctx.lineTo(p.x - s * 0.34, p.y);
          ctx.lineTo(p.x + s * 0.34, p.y);
          ctx.closePath(); ctx.fill();
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - s * 0.72);
          ctx.lineTo(p.x - s * 0.44, p.y - s * 0.18);
          ctx.lineTo(p.x + s * 0.44, p.y - s * 0.18);
          ctx.closePath(); ctx.fill();
        } else if (item.kind === 'house') {
          const wall = o.tone > 0.5 ? [238, 224, 196] : [222, 196, 168];
          const side = shade(wall, 0.8);
          const roof = o.tone > 0.33 ? [178, 84, 58] : [128, 92, 76];
          const corner = box(o.x, o.h - 1, o.z, o.w, o.tall, o.d, o.rot, [wall, side, roof]);
          if (item.d < 850) { // lamplit windows at dusk
            ctx.fillStyle = 'rgba(255,205,120,0.95)';
            for (let wy = 0; wy < 2; wy++) {
              for (let wx = -1; wx <= 1; wx++) {
                if ((wx + wy + Math.floor(o.tone * 9)) % 2) continue;
                const wp = corner(wx * o.w * 0.28, o.tall * (0.35 + wy * 0.34), -o.d / 2 - 0.3);
                const sp = project(wp[0], wp[1], wp[2]);
                if (sp) {
                  const r = clamp(900 / sp.z, 1, 4.5);
                  ctx.fillRect(sp.x - r / 2, sp.y - r / 2, r, r * 1.3);
                }
              }
            }
          }
        } else if (item.kind === 'turbine') {
          const topY = o.h + 62;
          line3([o.x, o.h, o.z], [o.x, topY, o.z], fogged([232, 234, 236], item.d), clamp(500 / item.d, 1, 4));
          const hub = project(o.x, topY, o.z);
          if (hub) {
            ctx.strokeStyle = fogged([240, 242, 244], item.d);
            ctx.lineWidth = clamp(420 / item.d, 1, 3.4);
            const blade = clamp(focal * 27 / hub.z, 3, 90);
            for (let i = 0; i < 3; i++) {
              const a = time * 1.9 + o.phase + i * (Math.PI * 2 / 3);
              ctx.beginPath();
              ctx.moveTo(hub.x, hub.y);
              ctx.lineTo(hub.x + Math.cos(a) * blade, hub.y + Math.sin(a) * blade);
              ctx.stroke();
            }
          }
        } else if (item.kind === 'boat') {
          const p = project(item.bx, 0, item.bz);
          if (!p || item.d > 3200) continue;
          const s = clamp(focal * 17 / p.z, 2, 54);
          ctx.fillStyle = fogged([70, 52, 44], item.d);
          ctx.beginPath();
          ctx.moveTo(p.x - s * 0.7, p.y); ctx.lineTo(p.x + s * 0.7, p.y);
          ctx.lineTo(p.x + s * 0.45, p.y + s * 0.2); ctx.lineTo(p.x - s * 0.45, p.y + s * 0.2);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(250,246,236,0.95)';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - s * 1.15); ctx.lineTo(p.x, p.y - s * 0.05);
          ctx.lineTo(p.x + s * 0.55, p.y - s * 0.05);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.4)';
          ctx.beginPath();
          ctx.moveTo(p.x - s * 0.7, p.y + s * 0.24);
          ctx.lineTo(p.x - s * 1.7, p.y + s * 0.4);
          ctx.stroke();
        } else if (item.kind === 'lighthouse') {
          const baseY = Math.max(2, o.h);
          for (let i = 0; i < 5; i++) {
            const w0 = 13 - i * 1.5, w1 = 13 - (i + 1) * 1.5;
            const y0 = baseY + i * 11, y1 = y0 + 11;
            poly3([[o.x - w0, y0, o.z], [o.x + w0, y0, o.z],
                   [o.x + w1, y1, o.z], [o.x - w1, y1, o.z]],
                  i % 2 ? '#c33f36' : '#f2ead8');
          }
          const lampY = baseY + 58;
          const lp = project(o.x, lampY, o.z);
          if (lp) {
            const beamA = time * 0.55;
            const bx = o.x + Math.sin(beamA) * 620, bz = o.z + Math.cos(beamA) * 620;
            poly3([[o.x, lampY, o.z], [bx, lampY - 26, bz], [bx, lampY + 6, bz]],
                  'rgba(255,226,150,0.16)');
            const r = clamp(2600 / lp.z, 2, 12);
            const halo = ctx.createRadialGradient(lp.x, lp.y, 0, lp.x, lp.y, r * 3.4);
            halo.addColorStop(0, 'rgba(255,240,190,0.95)');
            halo.addColorStop(1, 'rgba(255,220,140,0)');
            ctx.fillStyle = halo;
            ctx.beginPath(); ctx.arc(lp.x, lp.y, r * 3.4, 0, 7); ctx.fill();
          }
        }
      }
    }

    function drawClouds(time) {
      const list = [];
      for (const c of scenery.clouds) {
        // Slow drift east, wrapped around the archipelago.
        let x = c.x + time * 7;
        x = ((x + 6500) % 13000 + 13000) % 13000 - 6500;
        const p = project(x, c.y, c.z);
        if (!p || p.z > 9000 || p.z < 320) continue;
        list.push({ c, p });
      }
      list.sort((a, b) => b.p.z - a.p.z);
      for (const { c, p } of list.slice(0, 42)) {
        const s = Math.min(200, focal * c.s / p.z);
        if (s < 6) continue;
        const alpha = clamp(0.95 - p.z / 8500, 0.1, 0.62);
        for (let i = 0; i < c.puffs; i++) {
          const ox = Math.sin(c.seed + i * 2.4) * s * 0.55;
          const oy = Math.cos(c.seed * 2 + i * 1.7) * s * 0.13;
          const r = s * (0.34 + 0.16 * Math.sin(c.seed + i));
          const g = ctx.createRadialGradient(p.x + ox, p.y + oy - r * 0.3, 0, p.x + ox, p.y + oy, r);
          g.addColorStop(0, 'rgba(255,226,205,' + alpha + ')');
          g.addColorStop(0.7, 'rgba(238,190,175,' + alpha * 0.75 + ')');
          g.addColorStop(1, 'rgba(220,165,160,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(p.x + ox, p.y + oy, r * 1.5, r * 0.62, 0, 0, 7);
          ctx.fill();
        }
      }
    }

    // ---- rings and lanterns ----------------------------------------------
    function ringPoints(ring, scale) {
      const up = Math.abs(ring.ny) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
      let ax = up.y * ring.nz - up.z * ring.ny;
      let ay = up.z * ring.nx - up.x * ring.nz;
      let az = up.x * ring.ny - up.y * ring.nx;
      const al = Math.hypot(ax, ay, az) || 1;
      ax /= al; ay /= al; az /= al;
      const bx = ring.ny * az - ring.nz * ay;
      const by = ring.nz * ax - ring.nx * az;
      const bz = ring.nx * ay - ring.ny * ax;
      const pts = [];
      const R = ring.radius * (scale || 1);
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        pts.push([
          ring.x + (ax * Math.cos(a) + bx * Math.sin(a)) * R,
          ring.y + (ay * Math.cos(a) + by * Math.sin(a)) * R,
          ring.z + (az * Math.cos(a) + bz * Math.sin(a)) * R,
        ]);
      }
      return pts;
    }

    function drawRings(state, time) {
      const sorted = state.rings
        .map((ring, i) => ({ ring, i, d: Math.hypot(ring.x - cam.x, ring.y - cam.y, ring.z - cam.z) }))
        .sort((a, b) => b.d - a.d);
      for (const { ring, i, d } of sorted) {
        const isNext = i === state.ringIndex;
        const done = i < state.ringIndex;
        if (isNext) {
          // Beacon pillar so the mark reads from across the map.
          const groundY = Math.max(0, World.terrainHeight(ring.x, ring.z));
          poly3([[ring.x - 3, groundY, ring.z], [ring.x + 3, groundY, ring.z],
                 [ring.x + 3, ring.y + ring.radius + 130, ring.z],
                 [ring.x - 3, ring.y + ring.radius + 130, ring.z]],
                'rgba(255,211,77,0.13)');
          poly3(ringPoints(ring, 0.97), 'rgba(255,205,80,0.10)');
        }
        const pts = ringPoints(ring, 1 + (isNext ? Math.sin(time * 3.2) * 0.018 : 0));
        const colour = isNext ? '#ffd34d' : done ? 'rgba(110,230,150,0.2)' : 'rgba(190,215,255,0.34)';
        const width = clamp(focal * 3.4 / Math.max(40, d), 1.4, 15);
        for (const [w, alpha] of [[width * 2.6, 0.16], [width, 1]]) {
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = colour;
          ctx.lineWidth = w;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          let started = false;
          for (let k = 0; k <= pts.length; k++) {
            const p = project(...pts[k % pts.length]);
            if (!p) { started = false; continue; }
            if (!started) { ctx.moveTo(p.x, p.y); started = true; }
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        if (isNext) {
          // Number badge at the top of the gate.
          const top = project(ring.x, ring.y + ring.radius + 16, ring.z);
          if (top) {
            ctx.fillStyle = '#ffd34d';
            ctx.font = '800 ' + clamp(9000 / top.z, 11, 30) + 'px Arial';
            ctx.textAlign = 'center';
            ctx.fillText(String(i + 1), top.x, top.y);
          }
        }
      }
      // Lantern pickups: warm paper globes bobbing on the breeze.
      for (const lamp of state.lanterns) {
        if (lamp.taken) continue;
        const bobY = lamp.y + Math.sin(time * 1.6 + lamp.phase) * 4;
        const p = project(lamp.x, bobY, lamp.z);
        if (!p || p.z > 4200) continue;
        const r = clamp(focal * 4.6 / p.z, 1.6, 26);
        const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3);
        halo.addColorStop(0, 'rgba(255,190,90,0.85)');
        halo.addColorStop(1, 'rgba(255,160,60,0)');
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 3, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffb84d';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.78, r, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(160,80,20,0.8)';
        ctx.lineWidth = Math.max(1, r * 0.12);
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.4, r, 0, 0, 7); ctx.stroke();
        ctx.fillStyle = '#7a3c14';
        ctx.fillRect(p.x - r * 0.4, p.y - r * 1.18, r * 0.8, r * 0.24);
      }
    }

    // ---- particles ---------------------------------------------------------
    function burst(x, y, z, colour, count) {
      for (let i = 0; i < (count || 26); i++) {
        const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.5) * 1.6;
        const sp = 9 + Math.random() * 22;
        particles.push({
          x, y, z,
          vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + 4, vz: Math.sin(a) * Math.cos(e) * sp,
          life: 0.9 + Math.random() * 0.7, maxLife: 1.6, colour, size: 2.4 + Math.random() * 2.6,
        });
      }
    }
    function drawParticles(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.vy -= 6 * dt;
        const s = project(p.x, p.y, p.z);
        if (!s) continue;
        ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.arc(s.x, s.y, clamp(focal * p.size / s.z, 1, 9), 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // ---- the aeroplane (chase view) ---------------------------------------
    function drawPlane(state, time, dt) {
      const agl = Logic.altitudeAgl(state);
      // Ground shadow: the pilot's height cue on final.
      const shadow = project(state.x, Logic.groundBelow(state) + 0.6, state.z);
      if (shadow && agl < 260) {
        const r = clamp(focal * 9 / shadow.z, 4, 90);
        ctx.fillStyle = 'rgba(20,26,34,' + clamp(0.42 - agl / 700, 0.05, 0.42) + ')';
        ctx.beginPath();
        ctx.ellipse(shadow.x, shadow.y, r, r * 0.34, -state.heading * 0.2, 0, 7);
        ctx.fill();
      }
      propAngle += dt * (6 + state.throttle * 46) * (state.engineOut ? 0.25 : 1);
      const S = H / 800;
      const cx = W / 2, cy = H * 0.575 + Math.sin(time * 2.1) * 2.2 * S;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(state.roll * 0.42);
      ctx.scale(S, S);
      const cream = '#f3e9d2', creamDark = '#d9c9a4', crimson = '#b7332c', crimsonDark = '#8e2620';

      // Propeller disc, seen through/around the fuselage from behind.
      ctx.fillStyle = 'rgba(40,36,34,0.10)';
      ctx.beginPath(); ctx.ellipse(0, -34, 86, 80, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(30,28,26,0.18)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(0, -34, 86, 80, 0, 0, 7); ctx.stroke();
      for (let i = 0; i < 2; i++) {
        const a = propAngle + i * Math.PI;
        ctx.strokeStyle = 'rgba(52,42,36,0.55)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 12, -34 + Math.sin(a) * 11);
        ctx.lineTo(Math.cos(a) * 82, -34 + Math.sin(a) * 76);
        ctx.stroke();
      }

      // Main wing: top surface, tapered, crimson with cream tips.
      const flex = Math.abs(state.roll) * 7 + clamp(state.speed - 60, 0, 40) * 0.06;
      const wing = (side) => {
        const tipY = -16 - flex;
        const grad = ctx.createLinearGradient(0, -30, 0, 6);
        grad.addColorStop(0, crimson); grad.addColorStop(1, crimsonDark);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(side * 14, -30);
        ctx.lineTo(side * 196, tipY - 13);
        ctx.lineTo(side * 206, tipY - 2);
        ctx.lineTo(side * 198, tipY + 12);
        ctx.lineTo(side * 16, 4);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(60,20,16,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
        // Cream tip cap.
        ctx.fillStyle = cream;
        ctx.beginPath();
        ctx.moveTo(side * 168, tipY - 11.4);
        ctx.lineTo(side * 196, tipY - 13);
        ctx.lineTo(side * 206, tipY - 2);
        ctx.lineTo(side * 198, tipY + 12);
        ctx.lineTo(side * 168, tipY + 9.6);
        ctx.closePath(); ctx.fill();
        // Aileron, deflecting against the bank.
        const defl = clamp(-state.roll, -1, 1) * side * 7;
        ctx.fillStyle = crimsonDark;
        ctx.beginPath();
        ctx.moveTo(side * 118, tipY + 8.5);
        ctx.lineTo(side * 196, tipY + 12);
        ctx.lineTo(side * 196, tipY + 12 + defl);
        ctx.lineTo(side * 118, tipY + 8.5 + defl);
        ctx.closePath(); ctx.fill();
        // Roundel.
        ctx.fillStyle = '#274b73';
        ctx.beginPath(); ctx.ellipse(side * 132, tipY - 1, 17, 8.5, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#f6f1e2';
        ctx.beginPath(); ctx.ellipse(side * 132, tipY - 1, 11, 5.4, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#e8a33d';
        ctx.beginPath(); ctx.ellipse(side * 132, tipY - 1, 5.5, 2.8, 0, 0, 7); ctx.fill();
      };
      wing(-1); wing(1);

      // Fuselage: tapered body from tail (near) to cowling (far).
      const body = ctx.createLinearGradient(-30, 0, 30, 0);
      body.addColorStop(0, creamDark); body.addColorStop(0.42, cream);
      body.addColorStop(0.62, '#fff6e0'); body.addColorStop(1, creamDark);
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(-13, 58);
      ctx.bezierCurveTo(-30, 30, -31, -16, -21, -48);
      ctx.bezierCurveTo(-14, -70, 14, -70, 21, -48);
      ctx.bezierCurveTo(31, -16, 30, 30, 13, 58);
      ctx.bezierCurveTo(5, 68, -5, 68, -13, 58);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(90,70,40,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
      // Crimson cheatline.
      ctx.fillStyle = crimson;
      ctx.beginPath();
      ctx.moveTo(-29, 6); ctx.quadraticCurveTo(0, 16, 29, 6);
      ctx.lineTo(27, 20); ctx.quadraticCurveTo(0, 30, -27, 20);
      ctx.closePath(); ctx.fill();
      // Canopy bubble with sky reflection.
      const glass = ctx.createLinearGradient(0, -64, 0, -6);
      glass.addColorStop(0, '#bfe0f2'); glass.addColorStop(0.5, '#5d87a8'); glass.addColorStop(1, '#33506b');
      ctx.fillStyle = glass;
      ctx.beginPath();
      ctx.moveTo(-15, -4);
      ctx.bezierCurveTo(-17, -38, -9, -62, 0, -64);
      ctx.bezierCurveTo(9, -62, 17, -38, 15, -4);
      ctx.bezierCurveTo(7, 3, -7, 3, -15, -4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(30,40,52,0.8)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.ellipse(-6, -44, 4.5, 13, 0.24, 0, 7); ctx.fill();
      // Pilot's helmet, just visible.
      ctx.fillStyle = '#7a4a28';
      ctx.beginPath(); ctx.arc(0, -22, 7.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#e8c39a';
      ctx.beginPath(); ctx.arc(0, -19, 5.4, 0, 7); ctx.fill();

      // Tailplane + fin with registration.
      ctx.fillStyle = crimson;
      ctx.beginPath();
      ctx.moveTo(-72, 44); ctx.lineTo(72, 44); ctx.lineTo(78, 56); ctx.lineTo(-78, 56);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(60,20,16,0.5)'; ctx.stroke();
      const fin = ctx.createLinearGradient(0, -6, 0, 62);
      fin.addColorStop(0, crimson); fin.addColorStop(1, crimsonDark);
      ctx.fillStyle = fin;
      ctx.beginPath();
      ctx.moveTo(-4, 62); ctx.lineTo(-4, 6);
      ctx.quadraticCurveTo(-3, -8, 6, -6);
      ctx.lineTo(13, 34); ctx.lineTo(12, 62);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff6e0';
      ctx.font = '800 10px Arial'; ctx.textAlign = 'center';
      ctx.save(); ctx.translate(4.5, 40); ctx.rotate(Math.PI / 2);
      ctx.fillText('SKY-1', 0, 3); ctx.restore();
      // Rudder deflection with the turn.
      ctx.fillStyle = 'rgba(90,20,16,0.65)';
      ctx.fillRect(11, 30, 3 + clamp(state.roll, -1, 1) * 2.4, 30);

      // Landing gear when slow or low.
      if (state.speed < 58 || agl < 90 || state.onGround) {
        ctx.strokeStyle = '#3c4048'; ctx.lineWidth = 5;
        for (const side of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(side * 18, 26); ctx.lineTo(side * 34, 66); ctx.stroke();
          ctx.fillStyle = '#22252b';
          ctx.beginPath(); ctx.ellipse(side * 36, 72, 8, 12, 0, 0, 7); ctx.fill();
          ctx.fillStyle = '#9aa2ae';
          ctx.beginPath(); ctx.arc(side * 36, 72, 3.6, 0, 7); ctx.fill();
        }
      }
      // Exhaust stubs + heat shimmer puffs are particles; nav lights here.
      const blink = (time * 1.4) % 1 < 0.12;
      ctx.fillStyle = '#ff4038';
      ctx.beginPath(); ctx.arc(-204, -16 - flex, 4.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#38e06a';
      ctx.beginPath(); ctx.arc(204, -16 - flex, 4.4, 0, 7); ctx.fill();
      if (blink) {
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath(); ctx.arc(0, 62, 4.6, 0, 7); ctx.fill();
      }
      ctx.restore();
    }

    // ---- cockpit ------------------------------------------------------------
    function gauge(cx, cy, r, label, drawFace) {
      ctx.save();
      ctx.translate(cx, cy);
      const bezel = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
      bezel.addColorStop(0, '#4a505c'); bezel.addColorStop(1, '#191d24');
      ctx.fillStyle = bezel;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#10141c';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, 7); ctx.fill();
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, 7); ctx.clip();
      drawFace(r * 0.86);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,214,150,0.92)';
      ctx.font = '700 ' + Math.max(9, r * 0.21) + 'px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(label, 0, r * 1.22);
      ctx.restore();
    }
    function needle(angle, len, colour) {
      ctx.strokeStyle = colour || '#ffd34d';
      ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-Math.sin(angle) * len * 0.18, Math.cos(angle) * len * 0.18);
      ctx.lineTo(Math.sin(angle) * len, -Math.cos(angle) * len);
      ctx.stroke();
      ctx.fillStyle = '#e8e2d2';
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
    }

    function drawCockpit(state, time) {
      const S = H / 800;
      // Windshield frame.
      ctx.fillStyle = '#23272f';
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(W * 0.10, 0); ctx.lineTo(W * 0.20, H * 0.66); ctx.lineTo(0, H * 0.78);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(W, 0); ctx.lineTo(W * 0.90, 0); ctx.lineTo(W * 0.80, H * 0.66); ctx.lineTo(W, H * 0.78);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(0, 0, W, H * 0.045);
      // Spinning prop arc across the nose.
      ctx.fillStyle = 'rgba(38,34,32,0.16)';
      ctx.beginPath(); ctx.ellipse(W / 2, H * 0.60, W * 0.30, H * 0.30, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#8e2620';
      ctx.beginPath();
      ctx.moveTo(W * 0.40, H * 0.72);
      ctx.quadraticCurveTo(W / 2, H * 0.60, W * 0.60, H * 0.72);
      ctx.lineTo(W * 0.62, H * 0.80); ctx.lineTo(W * 0.38, H * 0.80);
      ctx.closePath(); ctx.fill();
      // Panel.
      const panelY = H * 0.70;
      const panel = ctx.createLinearGradient(0, panelY, 0, H);
      panel.addColorStop(0, '#2e333d'); panel.addColorStop(1, '#171b21');
      ctx.fillStyle = panel;
      ctx.beginPath();
      ctx.moveTo(W * 0.06, H);
      ctx.lineTo(W * 0.13, panelY);
      ctx.quadraticCurveTo(W / 2, panelY - H * 0.055, W * 0.87, panelY);
      ctx.lineTo(W * 0.94, H);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,205,140,0.35)'; ctx.lineWidth = 2; ctx.stroke();
      // Rivets.
      ctx.fillStyle = 'rgba(210,200,180,0.5)';
      for (let i = 0; i < 16; i++) {
        ctx.beginPath();
        ctx.arc(W * (0.16 + i * 0.045), panelY + 14 + Math.sin(i / 15 * Math.PI) * -8, 2.2, 0, 7);
        ctx.fill();
      }
      const gy = H * 0.845, gr = 62 * S;
      const knots = state.speed * 1.944;
      gauge(W * 0.30, gy, gr, 'KNOTS', (r) => {
        for (let v = 0; v <= 200; v += 20) {
          const a = -2.35 + (v / 200) * 4.7;
          ctx.strokeStyle = v < 55 ? '#ff5347' : '#e8e2d2';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(Math.sin(a) * r * 0.78, -Math.cos(a) * r * 0.78);
          ctx.lineTo(Math.sin(a) * r * 0.92, -Math.cos(a) * r * 0.92);
          ctx.stroke();
          ctx.fillStyle = '#e8e2d2';
          ctx.font = '700 ' + r * 0.2 + 'px Arial'; ctx.textAlign = 'center';
          ctx.fillText(String(v), Math.sin(a) * r * 0.6, -Math.cos(a) * r * 0.6 + 4);
        }
        needle(-2.35 + clamp(knots, 0, 200) / 200 * 4.7, r * 0.82);
      });
      gauge(W * 0.435, gy, gr, 'HORIZON', (r) => {
        ctx.save();
        ctx.rotate(-state.roll);
        ctx.translate(0, clamp(state.pitch, -0.7, 0.7) * r * 0.9);
        ctx.fillStyle = '#4a7db5'; ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 1.4);
        ctx.fillStyle = '#8a5f3a'; ctx.fillRect(-r * 1.4, 0, r * 2.8, r * 1.4);
        ctx.fillStyle = '#fff';
        ctx.fillRect(-r * 1.4, -1.2, r * 2.8, 2.4);
        ctx.restore();
        ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, 0); ctx.lineTo(-r * 0.16, 0); ctx.lineTo(0, r * 0.13);
        ctx.lineTo(r * 0.16, 0); ctx.lineTo(r * 0.55, 0);
        ctx.stroke();
      });
      gauge(W * 0.57, gy, gr, 'FEET', (r) => {
        const feet = state.y * 3.281;
        for (let v = 0; v < 10; v++) {
          const a = v / 10 * Math.PI * 2;
          ctx.fillStyle = '#e8e2d2';
          ctx.font = '700 ' + r * 0.22 + 'px Arial'; ctx.textAlign = 'center';
          ctx.fillText(String(v), Math.sin(a) * r * 0.68, -Math.cos(a) * r * 0.68 + 5);
        }
        needle((feet % 1000) / 1000 * Math.PI * 2, r * 0.82);
        needle((feet % 10000) / 10000 * Math.PI * 2, r * 0.52, '#e8e2d2');
      });
      gauge(W * 0.705, gy, gr, 'HEADING', (r) => {
        const hdg = ((state.heading * 180 / Math.PI) % 360 + 360) % 360;
        ctx.save();
        ctx.rotate(-state.heading);
        const names = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'];
        names.forEach((n, i) => {
          const a = i * Math.PI / 6;
          ctx.fillStyle = n === 'N' ? '#ffd34d' : '#e8e2d2';
          ctx.font = '800 ' + r * 0.24 + 'px Arial'; ctx.textAlign = 'center';
          ctx.fillText(n, Math.sin(a) * r * 0.66, -Math.cos(a) * r * 0.66 + 6);
        });
        ctx.restore();
        ctx.fillStyle = '#ffd34d';
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.95); ctx.lineTo(-6, -r * 0.78); ctx.lineTo(6, -r * 0.78);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '800 ' + r * 0.26 + 'px Arial'; ctx.textAlign = 'center';
        ctx.fillText(String(Math.round(hdg)).padStart(3, '0') + '°', 0, r * 0.34);
      });
      // Throttle quadrant + yoke.
      const qx = W * 0.815, qy = H * 0.80;
      ctx.fillStyle = '#10141c';
      ctx.fillRect(qx - 16 * S, qy - 62 * S, 32 * S, 124 * S);
      ctx.strokeStyle = 'rgba(255,205,140,0.5)'; ctx.strokeRect(qx - 16 * S, qy - 62 * S, 32 * S, 124 * S);
      const leverY = qy + 52 * S - state.throttle * 104 * S;
      ctx.strokeStyle = '#c8ccd4'; ctx.lineWidth = 6 * S;
      ctx.beginPath(); ctx.moveTo(qx, qy + 58 * S); ctx.lineTo(qx, leverY); ctx.stroke();
      ctx.fillStyle = '#b7332c';
      ctx.beginPath(); ctx.arc(qx, leverY, 13 * S, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,214,150,0.92)';
      ctx.font = '700 ' + 11 * S + 'px Arial'; ctx.textAlign = 'center';
      ctx.fillText('THROTTLE', qx, qy + 82 * S);
      ctx.save();
      ctx.translate(W / 2, H * 1.075);
      ctx.scale(0.88, 0.88);
      ctx.rotate(state.roll * 0.8);
      ctx.strokeStyle = '#14181f'; ctx.lineWidth = 15 * S; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-118 * S, -58 * S);
      ctx.quadraticCurveTo(-60 * S, -104 * S, 0, -96 * S);
      ctx.quadraticCurveTo(60 * S, -104 * S, 118 * S, -58 * S);
      ctx.stroke();
      ctx.fillStyle = '#23272f';
      ctx.beginPath(); ctx.arc(0, -92 * S, 25 * S, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd34d';
      ctx.font = '800 ' + 13 * S + 'px Arial'; ctx.textAlign = 'center';
      ctx.fillText('SKY', 0, -87 * S);
      ctx.restore();
      // Placard.
      ctx.fillStyle = 'rgba(255,214,150,0.85)';
      ctx.font = '700 ' + 12 * S + 'px Arial'; ctx.textAlign = 'left';
      ctx.fillText('LANTERN RUN · SKY-1 · MIND THE DUSK', W * 0.155, H * 0.755);
    }

    // ---- HUD ------------------------------------------------------------------
    function panel(x, y, w, h, alpha) {
      ctx.fillStyle = 'rgba(13,18,28,' + (alpha || 0.62) + ')';
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(255,205,140,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    function fmtTime(sec) {
      sec = Math.max(0, Math.ceil(sec));
      return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    }

    function drawHud(state, time, cockpit) {
      const S = H / 800;
      const knots = Math.round(state.speed * 1.944);
      const feet = Math.round(state.y * 3.281);
      const hdgDeg = ((state.heading * 180 / Math.PI) % 360 + 360) % 360;

      // Mission panel, top-left.
      panel(16, 16, 248 * S, 104 * S);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffd34d';
      ctx.font = '800 ' + 15 * S + 'px Arial';
      ctx.fillText(state.ringIndex >= state.rings.length
        ? '✦ BRING HER HOME' : '◎ RING ' + (state.ringIndex + 1) + ' / ' + state.rings.length, 30, 42 * S);
      ctx.fillStyle = '#f4ecd8';
      ctx.font = '700 ' + 21 * S + 'px Arial';
      ctx.fillText('SCORE ' + state.score.toLocaleString('en-US'), 30, 70 * S);
      ctx.font = '700 ' + 15 * S + 'px Arial';
      ctx.font = '700 ' + 14 * S + 'px Arial';
      ctx.fillStyle = state.timeLeft < 45 ? '#ff7a6a' : '#cfe3f5';
      ctx.fillText('☾ DUSK ' + fmtTime(state.timeLeft), 30, 94 * S);
      ctx.fillStyle = '#ffb84d';
      ctx.fillText('◆ LANTERNS ' + state.lanternsTaken + '/' + state.lanterns.length, 130 * S, 94 * S);
      if (state.combo > 1) {
        ctx.fillStyle = '#ffd34d';
        ctx.textAlign = 'right';
        ctx.fillText('COMBO ×' + state.combo, 250 * S, 70 * S);
        ctx.textAlign = 'left';
      }

      // Compass tape, top-centre.
      const tapeW = 430 * S, tapeX = W / 2 - tapeW / 2, tapeY = 16;
      panel(tapeX, tapeY, tapeW, 44 * S, 0.55);
      ctx.save();
      ctx.beginPath(); ctx.roundRect(tapeX, tapeY, tapeW, 44 * S, 12); ctx.clip();
      const pxPerDeg = tapeW / 120;
      for (let d = -70; d <= 70; d += 5) {
        const deg = Math.round((hdgDeg + d) / 5) * 5;
        const x = W / 2 + (deg - hdgDeg) * pxPerDeg;
        const norm = ((deg % 360) + 360) % 360;
        ctx.strokeStyle = 'rgba(240,236,220,0.85)';
        ctx.lineWidth = norm % 30 === 0 ? 2.2 : 1.1;
        ctx.beginPath();
        ctx.moveTo(x, tapeY + 30 * S);
        ctx.lineTo(x, tapeY + (norm % 30 === 0 ? 18 : 24) * S);
        ctx.stroke();
        if (norm % 30 === 0) {
          const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[norm] || String(norm / 10);
          ctx.fillStyle = norm === 0 ? '#ffd34d' : '#f4ecd8';
          ctx.font = '800 ' + 14 * S + 'px Arial'; ctx.textAlign = 'center';
          ctx.fillText(label, x, tapeY + 15 * S);
        }
      }
      // Gold diamond: bearing to the next ring (or home).
      const guide = Logic.ringGuidance(state);
      let relDeg = null;
      if (guide) relDeg = guide.relativeBearing * 180 / Math.PI;
      else relDeg = Logic.wrapAngle(Math.atan2(-state.x, -state.z - 0) - state.heading) * 180 / Math.PI;
      if (relDeg !== null && Math.abs(relDeg) < 62) {
        const x = W / 2 + relDeg * pxPerDeg;
        ctx.fillStyle = '#ffd34d';
        ctx.beginPath();
        ctx.moveTo(x, tapeY + 34 * S); ctx.lineTo(x - 6 * S, tapeY + 42 * S);
        ctx.lineTo(x + 6 * S, tapeY + 42 * S);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = '#ffd34d';
      ctx.beginPath();
      ctx.moveTo(W / 2, tapeY + 46 * S);
      ctx.lineTo(W / 2 - 7 * S, tapeY + 56 * S);
      ctx.lineTo(W / 2 + 7 * S, tapeY + 56 * S);
      ctx.closePath(); ctx.fill();
      ctx.font = '800 ' + 15 * S + 'px Arial'; ctx.textAlign = 'center';
      ctx.fillText(String(Math.round(hdgDeg)).padStart(3, '0') + '°', W / 2, tapeY + 74 * S);

      if (!cockpit) {
        // Airspeed tape (left) and altitude tape (right).
        const tape = (x, value, step, unit, colour) => {
          const th = 300 * S, ty = H / 2 - th / 2;
          panel(x, ty, 74 * S, th, 0.5);
          ctx.save();
          ctx.beginPath(); ctx.roundRect(x, ty, 74 * S, th, 12); ctx.clip();
          const pxPer = th / (step * 6);
          const base = Math.round(value / step) * step;
          for (let v = base - step * 4; v <= base + step * 4; v += step) {
            if (v < 0) continue;
            const y = H / 2 - (v - value) * pxPer;
            ctx.strokeStyle = 'rgba(240,236,220,0.8)'; ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.moveTo(x + 52 * S, y); ctx.lineTo(x + 66 * S, y); ctx.stroke();
            ctx.fillStyle = '#e9e2cf';
            ctx.font = '700 ' + 13 * S + 'px Arial'; ctx.textAlign = 'right';
            ctx.fillText(String(v), x + 48 * S, y + 4 * S);
          }
          ctx.restore();
          ctx.fillStyle = colour;
          ctx.beginPath(); ctx.roundRect(x + 4 * S, H / 2 - 17 * S, 66 * S, 34 * S, 7); ctx.fill();
          ctx.fillStyle = '#141a26';
          ctx.font = '800 ' + 18 * S + 'px Arial'; ctx.textAlign = 'center';
          ctx.fillText(String(value), x + 37 * S, H / 2 + 2 * S);
          ctx.font = '700 ' + 10 * S + 'px Arial';
          ctx.fillText(unit, x + 37 * S, H / 2 + 14 * S);
        };
        tape(18, knots, 20, 'KNOTS', state.stalled ? '#ff5347' : '#ffd34d');
        tape(W - 92 * S, feet, 200, 'FEET', '#bfe0f2');
        // Vertical speed + AGL under the altimeter.
        ctx.fillStyle = '#e9e2cf';
        ctx.font = '700 ' + 13 * S + 'px Arial'; ctx.textAlign = 'center';
        const vs = Math.round(state.verticalSpeed * 196.85);
        ctx.fillText((vs >= 0 ? '▲ ' : '▼ ') + Math.abs(vs) + ' fpm', W - 55 * S, H / 2 + 178 * S);
        ctx.fillText('AGL ' + Math.max(0, Math.round(Logic.altitudeAgl(state) * 3.281)) + ' ft',
                     W - 55 * S, H / 2 + 198 * S);
      }

      // Minimap, top-right.
      const mapS = 172 * S, mapX = W - mapS - 16, mapY = 16;
      panel(mapX, mapY, mapS, mapS, 0.66);
      ctx.save();
      ctx.beginPath(); ctx.roundRect(mapX, mapY, mapS, mapS, 12); ctx.clip();
      ctx.fillStyle = '#27536e';
      ctx.fillRect(mapX, mapY, mapS, mapS);
      const toMap = (x, z) => [
        mapX + mapS / 2 + x / 11500 * mapS,
        mapY + mapS / 2 - (z - 600) / 11500 * mapS,
      ];
      World.ISLANDS.forEach((isl, idx) => {
        const [ix, iy] = toMap(isl.x, isl.z);
        const r = isl.r / 11500 * mapS * 1.5;
        ctx.fillStyle = isl.volcano ? '#7d8a5a' : '#5d9153';
        // Irregular coastline from three overlapping lobes, no outline.
        for (const [ox, oy, rr] of [[0, 0, 1], [0.42, 0.2, 0.62], [-0.4, -0.24, 0.58]]) {
          const wob = Math.sin(idx * 2.7 + ox * 5) * 0.14;
          ctx.beginPath();
          ctx.ellipse(ix + ox * r, iy + oy * r, r * rr, r * rr * (0.88 + wob), idx * 0.7, 0, 7);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(240,220,170,0.35)';
        ctx.beginPath(); ctx.ellipse(ix, iy, r * 0.55, r * 0.48, idx * 0.7, 0, 7); ctx.fill();
        if (isl.volcano) {
          ctx.fillStyle = '#e8e2d2';
          ctx.beginPath();
          ctx.moveTo(ix, iy - r * 0.34); ctx.lineTo(ix - r * 0.3, iy + r * 0.22);
          ctx.lineTo(ix + r * 0.3, iy + r * 0.22);
          ctx.closePath(); ctx.fill();
        }
      });
      const [rx0, ry0] = toMap(0, -490), [rx1, ry1] = toMap(0, 490);
      ctx.strokeStyle = '#f4f1e6'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(rx0, ry0); ctx.lineTo(rx1, ry1); ctx.stroke();
      state.rings.forEach((ring, i) => {
        const [px, py] = toMap(ring.x, ring.z);
        ctx.fillStyle = i === state.ringIndex ? '#ffd34d'
          : i < state.ringIndex ? 'rgba(110,230,150,0.85)' : 'rgba(200,220,250,0.55)';
        ctx.beginPath(); ctx.arc(px, py, i === state.ringIndex ? 5 + Math.sin(time * 4) * 1.4 : 3, 0, 7); ctx.fill();
      });
      const [px, py] = toMap(state.x, state.z);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(state.heading);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#b7332c'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -9 * S); ctx.lineTo(6 * S, 7 * S); ctx.lineTo(0, 3.4 * S); ctx.lineTo(-6 * S, 7 * S);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#ffd34d';
      ctx.font = '800 ' + 13 * S + 'px Arial'; ctx.textAlign = 'center';
      ctx.fillText('N', mapX + mapS / 2, mapY + 16 * S);
      ctx.restore();

      // Bottom bars: throttle, fuel, hull, wind.
      if (!cockpit) {
        const bw = 430 * S, bx = W / 2 - bw / 2, by = H - 64 * S;
        panel(bx, by, bw, 50 * S, 0.58);
        const bar = (x, label, frac, colour) => {
          ctx.fillStyle = '#cfe3f5';
          ctx.font = '700 ' + 11 * S + 'px Arial'; ctx.textAlign = 'left';
          ctx.fillText(label, x, by + 17 * S);
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.beginPath(); ctx.roundRect(x, by + 22 * S, 118 * S, 13 * S, 6); ctx.fill();
          ctx.fillStyle = colour;
          ctx.beginPath(); ctx.roundRect(x, by + 22 * S, 118 * S * clamp(frac, 0, 1), 13 * S, 6); ctx.fill();
        };
        bar(bx + 16 * S, 'THROTTLE', state.throttle, '#ffd34d');
        bar(bx + 152 * S, 'FUEL', state.fuel / 100, state.fuel < 22 ? '#ff5347' : '#ffb84d');
        bar(bx + 288 * S, 'HULL', state.hull / 100, state.hull < 35 ? '#ff5347' : '#7ee2a0');
        ctx.fillStyle = '#cfe3f5';
        ctx.font = '700 ' + 11 * S + 'px Arial'; ctx.textAlign = 'right';
        const windKt = Math.round(Math.abs(state.wind) * 1.944);
        ctx.fillText('WIND ' + (state.wind >= 0 ? '→' : '←') + windKt + 'kt', bx + bw - 12 * S, by + 17 * S);
      }

      // Flight-path reticle.
      if (!cockpit && state.phase === 'flying') {
        ctx.strokeStyle = 'rgba(255,211,77,0.9)';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(W / 2, H * 0.44, 15 * S, 0, 7); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(W / 2 - 30 * S, H * 0.44); ctx.lineTo(W / 2 - 16 * S, H * 0.44);
        ctx.moveTo(W / 2 + 16 * S, H * 0.44); ctx.lineTo(W / 2 + 30 * S, H * 0.44);
        ctx.stroke();
      }

      // Off-screen ring arrow.
      if (guide && Math.abs(guide.relativeBearing) > 0.85 && state.phase === 'flying') {
        const a = guide.relativeBearing;
        const ex = W / 2 + Math.sin(a) * W * 0.40;
        const ey = H * 0.46 - Math.cos(a) * H * 0.30;
        ctx.save();
        ctx.translate(clamp(ex, 60, W - 60), clamp(ey, 110, H - 130));
        ctx.rotate(a);
        ctx.fillStyle = '#ffd34d';
        ctx.beginPath();
        ctx.moveTo(0, -22 * S); ctx.lineTo(14 * S, 10 * S); ctx.lineTo(0, 2 * S); ctx.lineTo(-14 * S, 10 * S);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#ffd34d';
        ctx.font = '800 ' + 14 * S + 'px Arial'; ctx.textAlign = 'center';
        ctx.fillText(Math.round(guide.range) + ' m', clamp(ex, 60, W - 60), clamp(ey, 110, H - 130) + 34 * S);
      } else if (guide && state.phase === 'flying') {
        ctx.fillStyle = 'rgba(255,211,77,0.95)';
        ctx.font = '800 ' + 15 * S + 'px Arial'; ctx.textAlign = 'center';
        ctx.fillText('◎ ' + Math.round(guide.range) + ' m', W / 2, H * 0.44 + 44 * S);
      }

      // Toasts and warnings.
      if (state.messageTime > 0 && state.message) {
        ctx.font = '800 ' + 21 * S + 'px Arial';
        const tw = ctx.measureText(state.message).width + 44 * S;
        panel(W / 2 - tw / 2, 104 * S, tw, 42 * S, 0.66);
        ctx.fillStyle = '#ffe9bd'; ctx.textAlign = 'center';
        ctx.fillText(state.message, W / 2, 132 * S);
      }
      const warnings = [];
      if (state.stalled) warnings.push(['STALL — NOSE DOWN, ADD POWER', '#ff5347']);
      if (state.engineOut) warnings.push(['ENGINE OUT — GLIDE HOME', '#ff5347']);
      else if (state.fuel < 18 && state.phase === 'flying') warnings.push(['LOW FUEL — LAND TO REFUEL', '#ffb84d']);
      if (state.speed > Logic.MAX_SPEED) warnings.push(['OVERSPEED — AIRFRAME STRESS', '#ff7a6a']);
      warnings.forEach(([text, colour], i) => {
        if ((time * 2 + i) % 1 > 0.82) return; // blink
        ctx.font = '900 ' + 24 * S + 'px Arial';
        const tw = ctx.measureText(text).width + 40 * S;
        panel(W / 2 - tw / 2, H * 0.30 + i * 52 * S, tw, 44 * S, 0.72);
        ctx.fillStyle = colour; ctx.textAlign = 'center';
        ctx.fillText(text, W / 2, H * 0.30 + i * 52 * S + 31 * S);
      });
    }

    // ---- overlays -------------------------------------------------------------
    function button(id, cx, cy, w, h, label, primary) {
      const x = cx - w / 2, y = cy - h / 2;
      buttons.push({ id, x, y, w, h });
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      if (primary) { g.addColorStop(0, '#e8a33d'); g.addColorStop(1, '#c96a24'); }
      else { g.addColorStop(0, 'rgba(38,48,66,0.92)'); g.addColorStop(1, 'rgba(22,28,40,0.92)'); }
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
      ctx.strokeStyle = primary ? '#ffe0ae' : 'rgba(255,205,140,0.55)';
      ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = primary ? '#2a1a08' : '#f4ecd8';
      ctx.font = '900 ' + h * 0.36 + 'px Arial';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, cy + 1);
      ctx.textBaseline = 'alphabetic';
    }

    function drawTitle(state, time) {
      const S = H / 800;
      const vign = ctx.createLinearGradient(0, 0, 0, H);
      vign.addColorStop(0, 'rgba(10,16,30,0.42)');
      vign.addColorStop(0.45, 'rgba(10,16,30,0.05)');
      vign.addColorStop(1, 'rgba(10,14,24,0.55)');
      ctx.fillStyle = vign;
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd34d';
      ctx.font = '700 ' + 19 * S + 'px Arial';
      ctx.fillText('✦  T H E   D U S K   C O U R I E R   R U N  ✦', W / 2, H * 0.135);
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 18 * S; ctx.shadowOffsetY = 5 * S;
      ctx.fillStyle = '#fff6e0';
      ctx.font = '900 ' + 104 * S + 'px Georgia, serif';
      ctx.fillText('SKYBOUND', W / 2, H * 0.255);
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.fillStyle = '#ffb84d';
      ctx.font = '800 ' + 34 * S + 'px Arial';
      ctx.fillText('— L A N T E R N   R U N —', W / 2, H * 0.315);
      ctx.fillStyle = '#f4ecd8';
      ctx.font = '600 ' + 19 * S + 'px Arial';
      ctx.fillText('Fly the twelve gold rings around the archipelago, gather lanterns,', W / 2, H * 0.375);
      ctx.fillText('and land back on runway 36 before the light goes.', W / 2, H * 0.405);

      const pw = 640 * S, px = W / 2 - pw / 2, py = H * 0.445;
      panel(px, py, pw, 150 * S, 0.66);
      const rows = [
        ['Mouse / A·D / ←→', 'bank & turn'],
        ['Mouse / W·S / ↑↓', 'climb & dive'],
        ['Shift·Ctrl / wheel', 'throttle'],
        ['C camera · P pause · M sound', ''],
      ];
      ctx.font = '700 ' + 17 * S + 'px Arial';
      rows.forEach(([keys, what], i) => {
        const y = py + (34 + i * 31) * S;
        ctx.fillStyle = '#ffd34d'; ctx.textAlign = 'right';
        ctx.fillText(keys, W / 2 - 14 * S, y);
        ctx.fillStyle = '#e9e2cf'; ctx.textAlign = 'left';
        ctx.fillText(what, W / 2 + 14 * S, y);
      });
      button('start', W / 2, H * 0.715, 330 * S, 64 * S, '▶  TAKE OFF', true);
      ctx.fillStyle = 'rgba(244,236,216,0.85)';
      ctx.font = '600 ' + 15 * S + 'px Arial'; ctx.textAlign = 'center';
      ctx.fillText('or press Enter · land any time to refuel & repair · mind the stall', W / 2, H * 0.775);
    }

    function drawDebrief(state) {
      const S = H / 800;
      ctx.fillStyle = 'rgba(8,12,20,0.45)';
      ctx.fillRect(0, 0, W, H);
      const won = state.phase === 'won';
      const pw = 620 * S, ph = 470 * S;
      const px = W / 2 - pw / 2, py = H / 2 - ph / 2;
      panel(px, py, pw, ph, 0.88);
      ctx.textAlign = 'center';
      ctx.fillStyle = won ? '#ffd34d' : '#ff7a6a';
      ctx.font = '900 ' + 46 * S + 'px Georgia, serif';
      ctx.fillText(won ? '✦ LANTERNS LIT ✦' : 'SORTIE OVER', W / 2, py + 66 * S);
      ctx.fillStyle = '#f4ecd8';
      ctx.font = '600 ' + 18 * S + 'px Arial';
      ctx.fillText(state.endReason, W / 2, py + 100 * S);
      ctx.fillStyle = '#ffb84d';
      ctx.font = '900 ' + 30 * S + 'px Arial';
      ctx.fillText(state.grade, W / 2, py + 146 * S);
      const stats = [
        ['Score', state.score.toLocaleString('en-US')],
        ['Rings flown', state.ringsFlown + ' / ' + state.rings.length + '   ·   dead-centre ' + state.centreHits],
        ['Lanterns gathered', state.lanternsTaken + ' / ' + state.lanterns.length],
        ['Best combo', '×' + Math.max(1, state.bestCombo)],
        ['Landings', String(state.landings) + (state.bestLanding ? '   ·   best +' + state.bestLanding : '')],
        ['Distance flown', (state.distance / 1000).toFixed(1) + ' km in ' + fmtTime(state.time)],
      ];
      ctx.font = '700 ' + 18 * S + 'px Arial';
      stats.forEach(([k, v], i) => {
        const y = py + (196 + i * 34) * S;
        ctx.fillStyle = '#9fb8cc'; ctx.textAlign = 'right';
        ctx.fillText(k, W / 2 - 16 * S, y);
        ctx.fillStyle = '#fff6e0'; ctx.textAlign = 'left';
        ctx.fillText(v, W / 2 + 16 * S, y);
      });
      button('restart', W / 2, py + ph - 48 * S, 300 * S, 56 * S, '↻  FLY AGAIN', true);
    }

    function drawPause() {
      const S = H / 800;
      ctx.fillStyle = 'rgba(8,12,20,0.5)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff6e0';
      ctx.font = '900 ' + 52 * S + 'px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', W / 2, H * 0.42);
      ctx.font = '600 ' + 18 * S + 'px Arial';
      ctx.fillText('P or Esc to resume · R to restart the sortie', W / 2, H * 0.48);
      button('resume', W / 2, H * 0.58, 280 * S, 56 * S, '▶  RESUME', true);
      button('restart', W / 2, H * 0.68, 280 * S, 56 * S, '↻  RESTART', false);
    }

    // ---- frame ------------------------------------------------------------------
    function updateCamera(state, view, dt) {
      let target;
      if (view.mode === 'orbit') {
        const a = view.time * 0.055 + 2.4;
        target = {
          x: Math.sin(a) * 1750, y: 430 + Math.sin(view.time * 0.13) * 60,
          z: Math.cos(a) * 1750 - 100,
          heading: Math.atan2(-Math.sin(a) * 1750, -(Math.cos(a) * 1750 - 100)) + Math.PI,
          pitch: -0.16, roll: 0,
        };
        // Look at the airfield.
        target.heading = Math.atan2(0 - target.x, -100 - target.z);
        cam = target;
        return;
      }
      if (view.mode === 'cockpit') {
        target = {
          x: state.x, y: state.y + 2.2, z: state.z,
          heading: state.heading, pitch: state.pitch * 0.92, roll: state.roll * 0.92,
        };
        cam = target;
        return;
      }
      // Chase: behind and above, lagging the turn for feel.
      const back = 30 + state.speed * 0.10;
      const fwd = Logic.forwardVector(state);
      target = {
        x: state.x - Math.sin(state.heading) * back,
        y: state.y - fwd.y * back * 0.55 + 10.5,
        z: state.z - Math.cos(state.heading) * back,
        heading: state.heading,
        pitch: state.pitch * 0.72 - 0.045,
        roll: state.roll * 0.45,
      };
      const groundY = World.terrainHeight(target.x, target.z) + 3.2;
      if (target.y < groundY) target.y = groundY;
      if (!cam || view.snap) { cam = target; return; }
      const k = 1 - Math.exp(-dt * 5.2);
      cam.x += (target.x - cam.x) * k;
      cam.y += (target.y - cam.y) * k;
      cam.z += (target.z - cam.z) * k;
      cam.heading += Logic.wrapAngle(target.heading - cam.heading) * (1 - Math.exp(-dt * 6.5));
      cam.pitch += (target.pitch - cam.pitch) * k;
      cam.roll += (target.roll - cam.roll) * k;
    }

    function draw(state, view) {
      buttons.length = 0;
      const dt = Math.min(0.05, view.dt || 0.016);
      updateCamera(state, view, dt);
      setCamera(cam);
      drawSky(state, view.time);
      drawSea(view.time);
      drawTerrain();
      drawRunway(state, view.time);
      drawScenery(state, view.time);
      drawRings(state, view.time);
      drawClouds(view.time);
      drawParticles(dt);
      const cockpit = view.mode === 'cockpit';
      if (view.mode === 'chase') drawPlane(state, view.time, dt);
      if (cockpit) drawCockpit(state, view.time);
      if (state.phase === 'flying' || state.phase === 'landed') {
        drawHud(state, view.time, cockpit);
      }
      if (state.phase === 'landed') {
        const S = H / 800;
        ctx.font = '800 ' + 19 * S + 'px Arial';
        const text = 'On the ground — refuelling & repairs. Throttle up (Shift) and rotate to fly on.';
        const tw = ctx.measureText(text).width + 44 * S;
        panel(W / 2 - tw / 2, H - 128 * S, tw, 42 * S, 0.7);
        ctx.fillStyle = '#ffe9bd'; ctx.textAlign = 'center';
        ctx.fillText(text, W / 2, H - 100 * S);
      }
      if (state.phase === 'title') drawTitle(state, view.time);
      if (state.phase === 'won' || state.phase === 'lost') drawDebrief(state);
      if (view.paused && state.phase === 'flying') drawPause();
    }

    return { draw, burst, buttons, resize };
  }

  const api = { create };
  global.SkyRender = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
