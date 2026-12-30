/**
 * Instagram Wrapped Renderer + Standalone Single-File HTML Exporter
 */
(function IGRendererFactory(global) {
  const fmt = (n) => Number(n || 0).toLocaleString("en-US");
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const IG_LOGO_SVG = (size = 13) => `
    <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5"/>
      <circle cx="12" cy="12" r="4.1"/>
      <circle cx="17.6" cy="6.4" r="1.2" fill="currentColor" stroke="none"/>
    </svg>
  `;

  function makeSwirlSVG(variant, idSuffix) {
    const palettes = {
      magenta: ["#feda75", "#fa7e1e", "#d62976", "#962fbf", "#4f5bd5", "#ff5ca8"],
      violet:  ["#962fbf", "#d62976", "#4f5bd5", "#833ab4", "#ff7a6b", "#c4a7ff"],
      sunset:  ["#feda75", "#f56040", "#e1306c", "#833ab4", "#ffbd69", "#ff5ca8"],
      electric:["#4f5bd5", "#962fbf", "#e1306c", "#f56040", "#feda75", "#5ce1e6"],
      rose:    ["#ff5ca8", "#d62976", "#feda75", "#962fbf", "#ff8fab", "#fa7e1e"],
      gold:    ["#feda75", "#fa7e1e", "#c8f560", "#d62976", "#833ab4", "#ff9f43"],
    };
    const [c1, c2, c3, c4, c5, c6] = palettes[variant] || palettes.magenta;
    const uid = `sw-${variant}-${idSuffix}`;

    return `
      <svg class="swirl-svg" viewBox="0 0 360 660" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="${uid}-a" cx="28%" cy="10%" r="65%">
            <stop offset="0%" stop-color="${c1}" stop-opacity="0.98"/>
            <stop offset="22%" stop-color="${c2}" stop-opacity="0.95"/>
            <stop offset="44%" stop-color="${c3}" stop-opacity="0.92"/>
            <stop offset="68%" stop-color="${c4}" stop-opacity="0.8"/>
            <stop offset="100%" stop-color="#141417" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="${uid}-b" cx="85%" cy="88%" r="62%">
            <stop offset="0%" stop-color="${c5}" stop-opacity="0.95"/>
            <stop offset="28%" stop-color="${c6}" stop-opacity="0.88"/>
            <stop offset="56%" stop-color="${c3}" stop-opacity="0.72"/>
            <stop offset="100%" stop-color="#141417" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="${uid}-r" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${c1}"/>
            <stop offset="28%" stop-color="${c2}"/>
            <stop offset="52%" stop-color="${c3}"/>
            <stop offset="76%" stop-color="${c4}"/>
            <stop offset="100%" stop-color="${c5}"/>
          </linearGradient>
          <filter id="${uid}-blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="14"/>
          </filter>
        </defs>
        <ellipse cx="110" cy="40" rx="220" ry="155" fill="url(#${uid}-a)"/>
        <ellipse cx="290" cy="610" rx="230" ry="175" fill="url(#${uid}-b)"/>
        <g fill="none" stroke="url(#${uid}-r)" opacity="0.62" filter="url(#${uid}-blur)">
          <ellipse cx="180" cy="52" rx="145" ry="52" stroke-width="18"/>
          <ellipse cx="180" cy="52" rx="205" ry="86" stroke-width="14"/>
          <ellipse cx="290" cy="605" rx="140" ry="58" stroke-width="16"/>
        </g>
        <g fill="none" stroke="url(#${uid}-r)" opacity="0.78">
          <ellipse cx="176" cy="46" rx="92" ry="30" stroke-width="6"/>
          <ellipse cx="176" cy="46" rx="134" ry="48" stroke-width="5"/>
          <ellipse cx="176" cy="46" rx="178" ry="68" stroke-width="3.5" opacity="0.55"/>
          <ellipse cx="18" cy="585" rx="115" ry="62" stroke-width="5" opacity="0.45" transform="rotate(-24 18 585)"/>
          <ellipse cx="322" cy="612" rx="128" ry="54" stroke-width="6" opacity="0.62" transform="rotate(-14 322 612)"/>
        </g>
        <path d="M -20 112 Q 90 12 205 78 T 385 38" fill="none" stroke="${c1}" stroke-width="4" opacity="0.78"/>
        <path d="M -20 132 Q 105 38 220 96 T 390 62" fill="none" stroke="${c6}" stroke-width="2.5" opacity="0.58"/>
        <path d="M -10 568 Q 130 645 255 552 T 390 595" fill="none" stroke="${c5}" stroke-width="3.5" opacity="0.68"/>
      </svg>
    `;
  }

  const src = (text, center = false) =>
    `<div class="src-tag${center ? " center" : ""}">Source: <strong>${esc(text)}</strong></div>`;

  function buildCards(D) {
    const P = D.profile;
    const DM = D.dms;
    const OB = D.obsession;
    const DS = D.doomscroll;
    const EG = D.ego;

    const top1 = DM.top_1on1[0] || { name: "Nobody yet", total: 0, sent: 0, recv: 0, reels_sent: 0, photos_sent: 0, first_date: "", last_date: "", source_file: "messages/inbox/*", avg_my_reply_min: null, avg_their_reply_min: null, reel_pct: 0 };
    const top2 = DM.top_1on1[1];
    const top5DM = DM.top_1on1.slice(0, 5);
    const totalFirstMe = DM.top_1on1.reduce((a, b) => a + (b.my_first || 0), 0);
    const totalFirstThem = DM.top_1on1.reduce((a, b) => a + (b.their_first || 0), 0);
    const totalDoubleMe = DM.top_1on1.reduce((a, b) => a + (b.my_double || 0), 0);
    const totalDoubleThem = DM.top_1on1.reduce((a, b) => a + (b.their_double || 0), 0);
    const highestReelFriend = [...DM.top_1on1].sort((a, b) => (b.reel_pct || 0) - (a.reel_pct || 0))[0] || top1;
    const bestie = OB.unofficial_besties[0] || { username: "n/a", story_likes: 0, post_likes: 0, comments: 0 };
    const topEmoji = DM.top_emojis[0] || { emoji: "😭", count: 0 };
    const topReact = DM.top_reactions[0] || { emoji: "❤", count: 0 };
    const topLikedCreator = DS.top_liked_creators[0] || { username: "n/a", count: 0 };
    const topSavedCreator = EG.top_saved_creators[0] || { username: "n/a", count: 0 };
    const topGroup = DM.top_groups[0] || { name: "None", total: 0 };

    const maxHr = Math.max(...DM.hourly_activity, 1);
    const peakHrIdx = DM.hourly_activity.indexOf(maxHr);
    const hourChartHTML = DM.hourly_activity
      .map((v, h) => {
        const pct = Math.max(6, Math.round((v / maxHr) * 100));
        const cls = h === peakHrIdx ? "peak" : (h >= 1 && h < 4 ? "late" : "");
        return `<div class="hour-bar ${cls}" style="height:${pct}%" title="${h}:00 — ${fmt(v)} msgs"></div>`;
      })
      .join("");

    const maxMo = Math.max(...(DM.monthly_activity.map((m) => m.count)), 1);
    const lastMo = DM.monthly_activity[DM.monthly_activity.length - 1]?.month || "";
    const moChartHTML = DM.monthly_activity
      .map((m) => {
        const pct = Math.max(8, Math.round((m.count / maxMo) * 100));
        return `
          <div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:3px">
            <div style="width:100%;height:56px;display:flex;align-items:flex-end">
              <div style="width:100%;height:${pct}%;border-radius:4px 4px 1px 1px;background:${m.month === lastMo ? "linear-gradient(180deg,#feda75,#d62976)" : "rgba(255,255,255,0.28)"}" title="${m.month}: ${fmt(m.count)} msgs"></div>
            </div>
            <span style="font-family:'JetBrains Mono',monospace;font-size:7.5px;color:rgba(255,255,255,0.45)">${m.month.slice(5)}</span>
          </div>`;
      })
      .join("");

    const avatarHTML = P.avatar
      ? `<img src="${P.avatar}" alt="${esc(P.name)}" />`
      : `<div class="avatar-fallback">${esc((P.username || "I")[0].toUpperCase())}</div>`;

    return [
      {
        id: "hero", category: "top", variant: "violet", accent: "#c4a7ff", glow: "rgba(150, 47, 191, 0.34)",
        pill: `@${P.username} · WRAPPED ${P.year}`,
        shareText: `My ${P.year} Instagram Wrapped (@${P.username}): ${fmt(DM.total_messages)} DMs, ${fmt(DS.liked_posts_total)} likes, ${fmt(EG.stories_posted)} stories posted!`,
        body: `
          <div class="avatar-ring">${avatarHTML}</div>
          <div class="card-title white" style="font-size:20px">${esc(P.name)}</div>
          <div class="card-sub" style="margin-top:-6px">@${esc(P.username)} · ${fmt(P.followers)} followers vs ${fmt(P.following)} following</div>
          ${src("personal_information.json, followers_1.json, following.json", true)}
          <div class="stat-grid-2x2">
            <div class="stat-cell"><div class="num">${fmt(DM.total_messages)}</div><div class="lbl">DM Messages</div>${src("messages/inbox/*/message_1.json", true)}</div>
            <div class="stat-cell"><div class="num">${fmt(DS.liked_posts_total)}</div><div class="lbl">Posts Liked</div>${src("likes/liked_posts.json", true)}</div>
            <div class="stat-cell"><div class="num">${fmt(EG.stories_posted)}</div><div class="lbl">Stories Posted</div>${src("media/stories.json", true)}</div>
            <div class="stat-cell"><div class="num">${fmt(DM.total_threads)}</div><div class="lbl">DM Threads</div>${src("messages/inbox/*", true)}</div>
          </div>`,
      },
      {
        id: "top-dms", category: "top", variant: "magenta", accent: "#ff7ab8", glow: "rgba(214, 41, 118, 0.34)",
        pill: "YOUR TOP DMs",
        shareText: `My #1 DM on Instagram: ${top1.name} with ${fmt(top1.total)} messages!`,
        body: `
          <div class="kicker">Who You Talked To Most</div>
          <div class="rank-list">
            ${top5DM.map((t, i) => `
              <div class="rank-row ${i === 0 ? "top" : ""}">
                <span class="rank-num">${i + 1}</span>
                <div class="rank-main">
                  <div class="rank-name">${esc(t.name)}</div>
                  <div class="rank-meta">${fmt(t.sent)} sent · ${fmt(t.recv)} recv · ${fmt(t.reels_sent)} reels sent</div>
                </div>
                <span class="rank-val">${fmt(t.total)}</span>
              </div>`).join("") || `<div class="note-box">No DM threads found in export.</div>`}
          </div>
          ${src("messages/inbox/*/message_1.json (+ message_2.json)", true)}`,
      },
      {
        id: "num1-deep", category: "top", variant: "sunset", accent: "#ffbd69", glow: "rgba(250, 126, 30, 0.32)",
        pill: "#1 RANK BREAKDOWN",
        shareText: `#1 DM: ${top1.name} — ${fmt(top1.sent)} sent, ${fmt(top1.reels_sent)} reels sent!`,
        body: `
          <div class="kicker">Your #1 DM Crown</div>
          <div class="card-title white" style="font-size:23px">${esc(top1.name)}</div>
          <div class="card-sub" style="margin-top:-6px">${esc(top1.first_date)} → ${esc(top1.last_date)}</div>
          <div class="stacked-metrics" style="gap:9px">
            <div class="stack-item"><div class="big">${fmt(top1.total)}</div><div class="lbl">Total Messages Exchanged</div></div>
            <div class="stat-grid-2x2" style="margin-top:0;gap:10px">
              <div class="stat-cell"><div class="num" style="font-size:22px">${fmt(top1.sent)}</div><div class="lbl">Sent by You</div></div>
              <div class="stat-cell"><div class="num" style="font-size:22px">${fmt(top1.recv)}</div><div class="lbl">Received</div></div>
              <div class="stat-cell"><div class="num" style="font-size:22px">${fmt(top1.reels_sent)}</div><div class="lbl">Reels You Sent</div></div>
              <div class="stat-cell"><div class="num" style="font-size:22px">${fmt(top1.photos_sent)}</div><div class="lbl">Photos You Sent</div></div>
            </div>
          </div>
          ${top2 ? `<div class="note-box">Runner-up <strong>${esc(top2.name)}</strong> hit <strong>${fmt(top2.total)}</strong> msgs (${fmt(top2.sent)} sent · ${fmt(top2.recv)} recv).</div>` : ""}
          ${src(top1.source_file || "messages/inbox/*", true)}`,
      },
      {
        id: "totals-stack", category: "top", variant: "electric", accent: "#b794ff", glow: "rgba(79, 91, 213, 0.34)",
        pill: "ALL-TIME DM TOTALS",
        shareText: `I sent ${fmt(DM.messages_sent)} messages, ${fmt(DM.reels_sent)} Reels, and ${fmt(DM.words_sent)} words on Instagram!`,
        body: `
          <div class="stacked-metrics">
            <div class="stack-item"><div class="big">${fmt(DM.messages_sent)}</div><div class="lbl">Messages Sent by You</div>${src("messages/inbox/*/message_*.json", true)}</div>
            <div class="stack-item"><div class="big">${fmt(DM.reels_sent)}</div><div class="lbl">Reels Sent (${fmt(DM.reels_received)} received)</div>${src("messages/inbox/*/message_*.json (share.link)", true)}</div>
            <div class="stack-item"><div class="big">${fmt(DM.words_sent)}</div><div class="lbl">Words Typed</div>${src("messages/inbox/*/message_*.json (content)", true)}</div>
          </div>`,
      },
      {
        id: "bestie-crush", category: "obsession", variant: "rose", accent: "#ff8fab", glow: "rgba(225, 48, 108, 0.36)",
        pill: "OBSESSION METRICS",
        shareText: `My Unofficial Bestie: @${bestie.username} (${fmt(bestie.story_likes)} story likes)!`,
        body: `
          <div class="kicker">The Unofficial Bestie</div>
          <div class="card-title white" style="font-size:24px">@${esc(bestie.username)}</div>
          <div class="card-sub" style="margin-top:-6px"><strong>${fmt(bestie.story_likes)}</strong> story likes · ${bestie.post_likes} post likes · ${bestie.comments} comments</div>
          ${src("story_interactions/story_likes.json, likes/liked_posts.json", true)}
          <div class="kicker" style="margin-top:8px">One-Sided Story Likes (Don't Follow You)</div>
          <div class="rank-list">
            ${OB.one_sided_likes.slice(0, 4).map((o, i) => `
              <div class="rank-row">
                <span class="rank-num">${i + 1}</span>
                <div class="rank-main"><div class="rank-name" style="font-size:14.5px">@${esc(o.username)}</div><div class="rank-meta">${o.post_likes} post likes · Not following you</div></div>
                <span class="rank-val">${o.story_likes} ♥</span>
              </div>`).join("") || `<div class="note-box">No one-sided story likes found.</div>`}
          </div>
          ${src("story_likes.json cross-checked vs followers_1.json", true)}`,
      },
      {
        id: "search-shame", category: "obsession", variant: "magenta", accent: "#ff5ca8", glow: "rgba(214, 41, 118, 0.42)",
        pill: "SEARCH HISTORY SHAME",
        shareText: "I unlocked my Instagram Wrapped Search History Shame.",
        body: `
          <div class="kicker">Recent Profile & Keyword Searches</div>
          <div class="card-title white" style="font-size:19px">Tap below to expose yourself</div>
          <div class="blur-reveal" onclick="event.stopPropagation(); this.classList.toggle('revealed')">
            <div class="blur-content">
              <div class="rank-list">
                ${OB.profile_searches.slice(0, 5).map((s, i) => `
                  <div class="rank-row">
                    <span class="rank-num">${i + 1}</span>
                    <div class="rank-main"><div class="rank-name" style="font-size:14.5px">@${esc(s.username)}</div><div class="rank-meta">${esc(s.date)}</div></div>
                    <span class="rank-val">🔍</span>
                  </div>`).join("") || `<div class="note-box">No recent profile searches logged.</div>`}
              </div>
              <div class="chip-wrap" style="margin-top:8px">
                ${OB.word_searches.slice(0, 4).map((w) => `<span class="chip hot">"${esc(w.query)}"</span>`).join("")}
              </div>
            </div>
            <div class="blur-hint"><span class="reveal-pill">👆 Tap to Reveal</span></div>
          </div>
          ${src("recent_searches/profile_searches.json, word_or_phrase_searches.json", true)}`,
      },
      {
        id: "frenemy", category: "obsession", variant: "violet", accent: "#c4a7ff", glow: "rgba(131, 58, 180, 0.36)",
        pill: "EX / FRENEMY TRACKER",
        shareText: `Blocked: ${OB.blocked.length}, Restricted: ${OB.restricted.length}, Unfollowed: ${OB.recently_unfollowed.length}`,
        body: `
          <div class="stat-grid-2x2" style="grid-template-columns:repeat(3,1fr);margin-top:0">
            <div class="stat-cell"><div class="num">${OB.blocked.length}</div><div class="lbl">Blocked</div></div>
            <div class="stat-cell"><div class="num">${OB.restricted.length}</div><div class="lbl">Restricted</div></div>
            <div class="stat-cell"><div class="num">${OB.recently_unfollowed.length}</div><div class="lbl">Unfollowed</div></div>
          </div>
          <div class="blur-reveal" onclick="event.stopPropagation(); this.classList.toggle('revealed')">
            <div class="blur-content" style="display:flex;flex-direction:column;gap:6px">
              <div class="note-box" style="text-align:left"><strong>🚫 Blocked:</strong> ${OB.blocked.map((x) => "@" + esc(x.username)).join(", ") || "None"}</div>
              <div class="note-box" style="text-align:left"><strong>🔇 Restricted:</strong> ${OB.restricted.map((x) => "@" + esc(x.username)).join(", ") || "None"}</div>
              <div class="note-box" style="text-align:left"><strong>👋 Unfollowed:</strong> ${OB.recently_unfollowed.map((x) => "@" + esc(x.username)).join(", ") || "None"}</div>
            </div>
            <div class="blur-hint"><span class="reveal-pill">👆 Tap to Reveal Names</span></div>
          </div>
          ${src("blocked_profiles.json, restricted_profiles.json, recently_unfollowed_profiles.json", true)}
          <div class="note-box"><strong>Ghost Follower Note:</strong> Meta's export does not log individual story viewer lists — only totals (${fmt(EG.total_story_impressions)} views).</div>
          ${src("past_instagram_insights/stories.json", true)}`,
      },
      {
        id: "simp-score", category: "psych", variant: "sunset", accent: "#ffbd69", glow: "rgba(250, 126, 30, 0.34)",
        pill: "TEXTING RATIO & SIMP SCORE",
        shareText: `Double-text ratio: ${fmt(totalDoubleMe)} by me vs ${fmt(totalDoubleThem)} by them!`,
        body: `
          <div class="kicker">Top 10 DMs Psychology</div>
          <div class="ratio-card">
            <div class="ratio-head"><span>You Text First (${fmt(totalFirstMe)})</span><span>They Do (${fmt(totalFirstThem)})</span></div>
            <div class="split-bar"><div class="split-a" style="width:${Math.round((100 * totalFirstMe) / Math.max(1, totalFirstMe + totalFirstThem))}%"></div><div class="split-b" style="width:${Math.round((100 * totalFirstThem) / Math.max(1, totalFirstMe + totalFirstThem))}%"></div></div>
          </div>
          <div class="ratio-card">
            <div class="ratio-head"><span>Your Double-Texts (${fmt(totalDoubleMe)})</span><span>Theirs (${fmt(totalDoubleThem)})</span></div>
            <div class="split-bar"><div class="split-a" style="width:${Math.round((100 * totalDoubleMe) / Math.max(1, totalDoubleMe + totalDoubleThem))}%"></div><div class="split-b" style="width:${Math.round((100 * totalDoubleThem) / Math.max(1, totalDoubleMe + totalDoubleThem))}%"></div></div>
          </div>
          <div class="ratio-card">
            <div class="ratio-head"><span>Avg Reply vs #1</span><span>${top1.avg_my_reply_min ?? "–"}m vs ${top1.avg_their_reply_min ?? "–"}m</span></div>
            <div class="rank-meta">With <strong>${esc(top1.name)}</strong></div>
          </div>
          <div class="ratio-card">
            <div class="ratio-head"><span>Reels-to-Messages Leader</span><span>${highestReelFriend.reel_pct || 0}% Reels</span></div>
            <div class="rank-meta"><strong>${esc(highestReelFriend.name)}</strong> (${fmt((highestReelFriend.reels_sent || 0) + (highestReelFriend.reels_recv || 0))} reels)</div>
          </div>
          ${src("messages/inbox/*/message_1.json (+ message_2.json)", true)}`,
      },
      {
        id: "brainrot", category: "psych", variant: "gold", accent: "#c8f560", glow: "rgba(200, 245, 96, 0.28)",
        pill: "BRAINROT VOCABULARY",
        shareText: `My #1 emoji: ${topEmoji.emoji} (${topEmoji.count}x)!`,
        body: `
          <div class="kicker">Most-Used DM Emojis</div>
          <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap">
            ${DM.top_emojis.slice(0, 5).map((e) => `<div style="text-align:center"><div style="font-size:28px;line-height:1">${e.emoji}</div><div style="font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;margin-top:3px;color:#fff">${e.count}</div></div>`).join("") || `<div class="note-box">No emoji data found.</div>`}
          </div>
          <div class="note-box">Top reaction: ${topReact.emoji} <strong>${fmt(topReact.count)}×</strong> · 💀 reactions: <strong>${fmt(DM.skull_reactions)}</strong> · 😭 reactions: <strong>${fmt(DM.cry_reactions)}</strong></div>
          <div class="kicker" style="margin-top:4px">Top Slang & Filler Words</div>
          <div class="chip-wrap">${DM.top_slang.map((w, i) => `<span class="chip ${i < 3 ? "hot" : ""}">${esc(w.word)} · ${fmt(w.count)}</span>`).join("") || `<span class="chip">Clean vocab!</span>`}</div>
          ${src("messages/inbox/*/message_*.json (content & reactions)", true)}`,
      },
      {
        id: "late-night", category: "psych", variant: "electric", accent: "#ff7ab8", glow: "rgba(150, 47, 191, 0.36)",
        pill: "LATE-NIGHT CONFESSIONS",
        shareText: `I sent ${fmt(DM.late_night_count)} DMs between 1:00 AM and 4:00 AM (${DM.late_night_pct}%)!`,
        body: `
          <div class="hero-stat xl">${DM.late_night_pct}%</div>
          <div class="card-sub" style="margin-top:-6px"><strong>${fmt(DM.late_night_count)}</strong> messages sent between <strong>1:00 AM – 4:00 AM</strong></div>
          <div class="hour-chart">${hourChartHTML}</div>
          <div class="hour-axis"><span>12a</span><span style="color:#ff7ab8">1-4a</span><span>12p</span><span style="color:#feda75">peak</span><span>11p</span></div>
          <div class="kicker" style="margin-top:6px">Monthly DM Trajectory</div>
          <div style="display:flex;gap:3px;align-items:flex-end;padding:2px 0">${moChartHTML}</div>
          ${src("messages/inbox/*/message_*.json (timestamp_ms)", true)}`,
      },
      {
        id: "voice-notes", category: "psych", variant: "rose", accent: "#ffbd69", glow: "rgba(214, 41, 118, 0.34)",
        pill: "VOICE NOTE MONOLOGUES",
        shareText: `I sent ${DM.audio_sent} voice notes (~${DM.voice_note_minutes_sent} mins) on Instagram!`,
        body: `
          <div class="kicker">Audio Activity</div>
          <div class="stacked-metrics">
            <div class="stack-item"><div class="big">${DM.audio_sent}</div><div class="lbl">Voice Notes Sent (~${DM.voice_note_minutes_sent} min est.)</div></div>
            <div class="stack-item"><div class="big">${DM.audio_received}</div><div class="lbl">Voice Notes Received (~${DM.voice_note_minutes_recv} min est.)</div></div>
          </div>
          <div class="note-box">Durations are estimated so multi-GB ZIPs stay fast without reading heavy audio files into RAM.</div>
          ${src("messages/inbox/*/message_*.json (audio_files)", true)}`,
      },
      {
        id: "doomscroll", category: "doom", variant: "electric", accent: "#feda75", glow: "rgba(250, 126, 30, 0.36)",
        pill: "DOOMSCROLLING DISTANCE",
        shareText: `I scrolled ${fmt(DS.scroll_meters)} meters on Instagram — ${DS.scroll_eiffel_towers}x the Eiffel Tower!`,
        body: `
          <div class="kicker">Estimated Thumb Distance</div>
          <div class="hero-stat xl">${fmt(DS.scroll_meters)}m</div>
          <div class="card-sub" style="margin-top:-6px"><strong>${DS.scroll_eiffel_towers}× Eiffel Towers</strong> · <strong>${DS.scroll_burj_khalifas}× Burj Khalifas</strong> · ${DS.scroll_everest_pct}% of Everest</div>
          <div class="stat-grid-2x2" style="margin-top:4px">
            <div class="stat-cell"><div class="num" style="font-size:22px">${DS.longest_session.duration_min}m</div><div class="lbl">Longest Binge</div><div class="rank-meta">${esc(DS.longest_session.date)}</div></div>
            <div class="stat-cell"><div class="num" style="font-size:22px">${DS.peak_hour_day.slice(0,3)} ${DS.peak_hour_time.replace(":00 ","")}</div><div class="lbl">Peak Brainrot Hr</div><div class="rank-meta">${fmt(DS.peak_hour_events)} events</div></div>
          </div>
          <div class="note-box">Fun quirk: Meta's <strong>stories_viewed.json</strong> held <strong>${fmt(DS.stories_viewed_actually_reels)} Reels</strong> out of ${fmt(DS.stories_viewed_file_total)} entries!</div>
          ${src("stories_viewed.json, videos_watched.json, posts_viewed.json, liked_posts.json", true)}`,
      },
      {
        id: "ads", category: "doom", variant: "sunset", accent: "#ff7a6b", glow: "rgba(253, 29, 29, 0.3)",
        pill: "AD VICTIM PROFILE",
        shareText: `Meta logged ${DS.ads_viewed} ads in my Instagram export!`,
        body: `
          <div class="kicker">Ads Logged in Export</div>
          <div class="hero-stat">${fmt(DS.ads_viewed)}</div>
          <div class="card-sub" style="margin-top:-6px">Sponsored posts surfaced in your feed export</div>
          ${src("ads_information/ads_and_topics/ads_viewed.json", true)}
          <div class="kicker" style="margin-top:6px">Who Meta Thinks You Are</div>
          <div class="chip-wrap">${DS.ad_categories.slice(0, 7).map((c, i) => `<span class="chip ${i >= 4 ? "hot" : ""}">${esc(c.replace("Facebook access (mobile): ", ""))}</span>`).join("") || `<span class="chip">No ad categories exported</span>`}</div>
          ${src("other_categories_used_to_reach_you.json", true)}
          <div class="kicker" style="margin-top:4px">Top Liked Hashtags</div>
          <div class="chip-wrap">${DS.top_liked_hashtags.slice(0, 6).map((h) => `<span class="chip">#${esc(h.tag)} (${h.count})</span>`).join("")}</div>
          ${src("likes/liked_posts.json", true)}`,
      },
      {
        id: "ego", category: "ego", variant: "magenta", accent: "#ff7ab8", glow: "rgba(214, 41, 118, 0.34)",
        pill: "CONTENT, EGO & VIP CLUB",
        shareText: `I posted ${EG.stories_posted} stories (${fmt(EG.total_story_impressions)} views) and kept ${EG.close_friends_count} Close Friends!`,
        body: `
          <div class="stat-grid-2x2" style="margin-top:0">
            <div class="stat-cell"><div class="num">${fmt(EG.stories_posted)}</div><div class="lbl">Stories Posted</div>${src("media/stories.json", true)}</div>
            <div class="stat-cell"><div class="num">${fmt(EG.total_story_impressions)}</div><div class="lbl">Total Story Views</div>${src("past_instagram_insights/stories.json", true)}</div>
            <div class="stat-cell"><div class="num">${fmt(EG.close_friends_count)}</div><div class="lbl">Close Friends VIP</div>${src("close_friends.json", true)}</div>
            <div class="stat-cell"><div class="num">${fmt(EG.recently_deleted)}</div><div class="lbl">Recently Deleted</div>${src("recently_deleted_content.json", true)}</div>
          </div>
          <div class="note-box"><strong>Top Story:</strong> "${esc(String(EG.top_story_title).replace(/\n/g, " "))}" — <strong>${fmt(EG.top_story_views)} views</strong> · ${fmt(EG.total_story_replies)} replies</div>
          <div class="note-box"><strong>Drafts Graveyard & Link Clicks:</strong> Not included in Meta's downloadable JSON export (stored locally in-app).</div>
          ${src("media/posts_1.json, media/reels.json, media/reposts.json", true)}`,
      },
      {
        id: "extras", category: "ego", variant: "gold", accent: "#feda75", glow: "rgba(254, 218, 117, 0.28)",
        pill: "BONUS STATS & RABBIT HOLES",
        shareText: `Saved: ${EG.saved_posts}, Reposts: ${EG.reposts}, Comments: ${EG.comments_made}, Threads viewed: ${EG.threads_viewed}!`,
        body: `
          <div class="kicker">Your Saved, Reposted & AI Brain</div>
          <div class="stat-grid-2x2" style="margin-top:0">
            <div class="stat-cell"><div class="num">${fmt(EG.saved_posts)}</div><div class="lbl">Saved Posts</div>${src("saved/saved_posts.json", true)}</div>
            <div class="stat-cell"><div class="num">${fmt(EG.reposts)}</div><div class="lbl">Reposts</div>${src("media/reposts.json", true)}</div>
            <div class="stat-cell"><div class="num">${fmt(EG.comments_made)}</div><div class="lbl">Comments Made</div>${src("comments/post_comments_1.json", true)}</div>
            <div class="stat-cell"><div class="num">${fmt(EG.threads_viewed)}</div><div class="lbl">Threads Viewed</div>${src("threads/threads_viewed.json", true)}</div>
          </div>
          <div class="note-box" style="text-align:left">
            <strong>#1 Liked Creator:</strong> @${esc(topLikedCreator.username)} (${topLikedCreator.count} likes)<br/>
            <strong>#1 Saved Creator:</strong> @${esc(topSavedCreator.username)} (${topSavedCreator.count} saves)<br/>
            <strong>#1 Group Chat:</strong> ${esc(topGroup.name)} (${topGroup.total} msgs)<br/>
            <strong>Meta AI Chats:</strong> ${EG.ai_conversations} conversations · Polls: ${EG.polls_voted}
          </div>
          ${src("ai_conversations.json, story_interactions/polls.json, messages/inbox/*", true)}`,
      },
    ];
  }

  function renderCardHTML(D, card, idx, inModal = false) {
    return `
      <article class="w-card" data-idx="${idx}" data-id="${card.id}" style="--accent:${card.accent};--glow:${card.glow}">
        <div class="swirl-layer">${makeSwirlSVG(card.variant, inModal ? "m" + idx : idx)}</div>
        <div class="card-vignette"></div>
        <div class="card-inner">
          <div class="card-chrome-top">
            <div class="chrome-circle">${inModal ? "‹" : idx + 1}</div>
            <div class="top-pill"><span class="dot"></span>${esc(card.pill)}</div>
            <div class="chrome-circle">${IG_LOGO_SVG(13)}</div>
          </div>
          <div class="card-body">${card.body}</div>
          <div class="card-chrome-bottom">
            <div class="bottom-brand">${IG_LOGO_SVG(14)} <span>for</span> <strong>@${esc(D.profile.username)}</strong> <span style="opacity:.38;font-size:8.5px;margin-left:3px;font-family:'JetBrains Mono',monospace">· solez.me</span></div>
            <button class="share-pill" data-share="${esc(card.shareText)}" onclick="event.stopPropagation(); window.__shareCard(this.dataset.share)">Share this story</button>
          </div>
        </div>
      </article>
    `;
  }

  /**
   * Generate a completely standalone, offline-ready single HTML file containing the user's Wrapped!
   */
  async function exportStandaloneHTML(D) {
    const cssText = await fetch("style.css").then((r) => r.text());
    const safeJson = JSON.stringify(D).replace(/<\/script>/gi, "<\\/script>");
    const rendererSrc = RendererSourceForExport();

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Instagram Wrapped ${D.profile.year} — @${esc(D.profile.username)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Syne:wght@700;800&display=swap" rel="stylesheet" />
  <style>${cssText}</style>
</head>
<body>
  <div class="app-shell">
    <div class="wrapped-view show">
      <header class="topbar">
        <div class="brand-lockup">
          <div class="ig-badge">${IG_LOGO_SVG(22)}</div>
          <div class="brand-text">
            <h1>Instagram Wrapped ${D.profile.year}</h1>
            <p>@${esc(D.profile.username)} · Standalone offline snapshot · 100% private</p>
          </div>
        </div>
        <div class="controls-row">
          <button class="pill-btn primary" id="btn-play-story">▶ Play Story Mode</button>
          <button class="pill-btn" id="btn-toggle-blur">👁 Reveal All Blurred</button>
        </div>
      </header>
      <nav class="filter-strip" id="filter-strip">
        <button class="pill-btn active" data-filter="all">All Cards (15)</button>
        <button class="pill-btn" data-filter="top">Top People & Totals</button>
        <button class="pill-btn" data-filter="obsession">Obsession & Stalker</button>
        <button class="pill-btn" data-filter="psych">DM & Chat Psych</button>
        <button class="pill-btn" data-filter="doom">Doomscroll & Ads</button>
        <button class="pill-btn" data-filter="ego">Ego & Extras</button>
      </nav>
      <main class="cards-grid" id="cards-grid"></main>
      <footer class="scroll-footer">Generated locally in-browser · Solely built by <a href="https://solez.me" target="_blank" rel="noopener" style="color:#fff;text-decoration:none;border-bottom:1px dotted rgba(255,255,255,.4)">Solez-ai (solez.me)</a> · Click any card for Story Mode · Use ← / → keys to flip stories.</footer>
    </div>
  </div>
  <div class="modal-backdrop" id="story-modal">
    <button class="modal-close" id="modal-close">✕</button>
    <button class="modal-nav-btn prev" id="modal-prev">‹</button>
    <div class="modal-stage">
      <div class="progress-bars" id="progress-bars"></div>
      <div class="modal-card-slot" id="modal-card-slot"></div>
    </div>
    <button class="modal-nav-btn next" id="modal-next">›</button>
  </div>
  <div class="toast" id="toast">Copied!</div>
  <script>
    window.WRAPPED_DATA = ${safeJson};
    ${rendererSrc}
    window.IGRenderer.mount(window.WRAPPED_DATA);
  </script>
</body>
</html>`;

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const cleanUser = String(D.profile.username || "instagram").replace(/[^a-z0-9._-]/gi, "_");
    a.download = `instagram-wrapped-${cleanUser}-${D.profile.year}.html`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }

  function RendererSourceForExport() {
    return `(${IGRendererFactory.toString()})(window);`;
  }

  function mount(D) {
    const cards = buildCards(D);
    let activeFilter = "all";
    let visible = [...cards];
    let modalIdx = 0;

    const grid = document.getElementById("cards-grid");
    const modal = document.getElementById("story-modal");
    const modalSlot = document.getElementById("modal-card-slot");
    const progBars = document.getElementById("progress-bars");
    const toast = document.getElementById("toast");

    const showToast = (msg) => {
      toast.textContent = msg;
      toast.classList.add("show");
      clearTimeout(window.__t);
      window.__t = setTimeout(() => toast.classList.remove("show"), 2400);
    };

    window.__shareCard = (text) => {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text + " — Instagram Wrapped by solez.me").catch(() => {});
      showToast("Copied shareable story caption!");
    };

    const renderGrid = () => {
      visible = activeFilter === "all" ? [...cards] : cards.filter((c) => c.category === activeFilter);
      grid.innerHTML = visible.map((c, i) => renderCardHTML(D, c, i, false)).join("");
      grid.querySelectorAll(".w-card").forEach((el) => {
        el.addEventListener("click", () => {
          modalIdx = Number(el.dataset.idx);
          modal.classList.add("open");
          renderModal();
        });
      });
    };

    const renderModal = () => {
      progBars.innerHTML = visible.map((_, i) => `<div class="prog-seg ${i < modalIdx ? "done" : i === modalIdx ? "active" : ""}" data-p="${i}"></div>`).join("");
      progBars.querySelectorAll(".prog-seg").forEach((seg) => {
        seg.addEventListener("click", () => { modalIdx = Number(seg.dataset.p); renderModal(); });
      });
      modalSlot.innerHTML = renderCardHTML(D, visible[modalIdx], modalIdx, true);
    };

    const filterStrip = document.getElementById("filter-strip");
    filterStrip.onclick = (e) => {
      const btn = e.target.closest(".pill-btn");
      if (!btn) return;
      filterStrip.querySelectorAll(".pill-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeFilter = btn.dataset.filter;
      renderGrid();
    };

    document.getElementById("btn-play-story").onclick = () => { modalIdx = 0; modal.classList.add("open"); renderModal(); };
    document.getElementById("btn-toggle-blur").onclick = () => {
      const all = document.querySelectorAll(".blur-reveal");
      const anyHidden = [...all].some((el) => !el.classList.contains("revealed"));
      all.forEach((el) => el.classList.toggle("revealed", anyHidden));
      document.getElementById("btn-toggle-blur").innerHTML = anyHidden ? "<span>🙈</span> Hide Blurred Cards" : "<span>👁</span> Reveal All Blurred";
    };
    document.getElementById("modal-close").onclick = () => modal.classList.remove("open");
    document.getElementById("modal-prev").onclick = () => { modalIdx = (modalIdx - 1 + visible.length) % visible.length; renderModal(); };
    document.getElementById("modal-next").onclick = () => { modalIdx = (modalIdx + 1) % visible.length; renderModal(); };
    modal.onclick = (e) => { if (e.target === modal) modal.classList.remove("open"); };

    if (!window.__igKeysBound) {
      window.__igKeysBound = true;
      document.addEventListener("keydown", (e) => {
        if (!modal.classList.contains("open")) return;
        if (e.key === "Escape") modal.classList.remove("open");
        if (e.key === "ArrowRight") { modalIdx = (modalIdx + 1) % visible.length; renderModal(); }
        if (e.key === "ArrowLeft") { modalIdx = (modalIdx - 1 + visible.length) % visible.length; renderModal(); }
      });
    }

    renderGrid();
  }

  global.IGRenderer = { buildCards, mount, exportStandaloneHTML };
})(window);
