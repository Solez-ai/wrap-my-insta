/**
 * 100% Client-Side Instagram Export Parser
 * Processes JSON files directly from ZipReader without ever touching giant media blobs.
 */
(function (global) {
  const SLANG_WORDS = new Set([
    "bro", "bruh", "fr", "ngl", "tbh", "idk", "ikr", "smh", "imo", "lowkey",
    "highkey", "cooked", "cook", "cooking", "cap", "bet", "real", "valid",
    "vibe", "vibes", "aura", "rizz", "sigma", "skibidi", "gyatt", "sybau",
    "ts", "pmo", "icl", "bfr", "deadass", "fam", "goated", "goat", "lol",
    "lmao", "lmfao", "rofl", "wtf", "omg", "omfg", "nah", "nahh", "yea",
    "yeah", "yo", "ayo", "wild", "crazy", "insane", "literally", "peak",
    "mid", "sus", "ratio", "fire", "lit", "chill", "flex", "ghost", "bhai",
    "vai", "accha", "thik", "areh", "uff", "mama", "broski", "gang", "dawg",
    "blud", "unc", "cope", "fumbled", "locked", "motion", "huzz", "glazing",
    "glaze", "yap", "yapping"
  ]);

  const WORD_RE = /[a-zA-Z]+(?:'[a-zA-Z]+)?/g;
  const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
  const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  // Fix Meta's infamous UTF-8 decoded as Latin-1 mojibake
  function fix(s) {
    if (typeof s !== "string") return "";
    // Fast check: only attempt decode if high Latin-1 bytes exist
    if (!/[\u00C0-\u00FF]/.test(s)) return s;
    try {
      const bytes = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c > 255) return s;
        bytes[i] = c;
      }
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return s;
    }
  }

  function fmtHour(h) {
    if (h === 0) return "12:00 AM";
    if (h < 12) return `${h}:00 AM`;
    if (h === 12) return "12:00 PM";
    return `${h - 12}:00 PM`;
  }

  function fmtDate(sec) {
    if (!sec) return "";
    return new Date(sec * 1000).toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
    });
  }

  function fmtDateTime(sec) {
    if (!sec) return "";
    const d = new Date(sec * 1000);
    return (
      d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" }) +
      " · " +
      d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })
    );
  }

  function getLv(item, label, title) {
    const arr = item?.label_values;
    if (!Array.isArray(arr)) return null;
    for (const lv of arr) {
      if (label && lv.label === label) return lv;
      if (title && lv.title === title) return lv;
    }
    return null;
  }

  function getOwnerFromLv(item) {
    const ow = getLv(item, null, "Owner");
    if (ow && Array.isArray(ow.dict)) {
      for (const d of ow.dict) {
        if (Array.isArray(d?.dict)) {
          for (const sub of d.dict) {
            if (sub?.label === "Username" && sub?.value) return fix(sub.value);
          }
        }
        if (d?.label === "Username" && d?.value) return fix(d.value);
      }
    }
    return null;
  }

  function getHashtagsFromLv(item) {
    const ht = getLv(item, null, "Hashtags");
    const tags = [];
    if (ht && Array.isArray(ht.dict)) {
      for (const d of ht.dict) {
        if (Array.isArray(d?.dict)) {
          for (const sub of d.dict) {
            if ((sub?.label === "Name" || sub?.label === "Tag" || sub?.label === "Hashtag") && sub?.value) {
              tags.push(fix(sub.value).toLowerCase());
            }
          }
        }
      }
    }
    return tags;
  }

  function inc(map, key, by = 1) {
    if (!key) return;
    map.set(key, (map.get(key) || 0) + by);
  }

  function topN(map, n, keyName = "username") {
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k, v]) => ({ [keyName]: k, count: v }));
  }

  function parseProfileList(data) {
    if (!Array.isArray(data)) return [];
    return data.map((item) => {
      const ts = item.timestamp || 0;
      let uname = "";
      let name = "";
      for (const lv of item.label_values || []) {
        if (lv.label === "Username") uname = fix(lv.value || "");
        else if (lv.label === "Name") name = fix(lv.value || "");
      }
      return {
        username: uname || name || "unknown",
        name: name || uname,
        date: fmtDate(ts),
        timestamp: ts,
      };
    });
  }

  function guessMime(path) {
    const l = path.toLowerCase();
    if (l.endsWith(".png")) return "image/png";
    if (l.endsWith(".webp")) return "image/webp";
    return "image/jpeg";
  }

  function bytesToDataUrl(bytes, mime) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return `data:${mime};base64,${btoa(bin)}`;
  }

  function findEntry(entries, suffix) {
    const norm = suffix.toLowerCase().replace(/\\/g, "/");
    return entries.find((e) => e.name.toLowerCase().endsWith(norm)) || null;
  }

  async function safeReadJSON(adapter, entry) {
    if (!entry) return null;
    try {
      return await adapter.readJSON(entry);
    } catch {
      return null;
    }
  }

  /**
   * Main analysis entry point
   */
  async function analyzeExport(adapter, onProgress = () => {}) {
    const entries = adapter.entries;
    const totalGB = (adapter.totalBytes / (1024 * 1024 * 1024)).toFixed(2);
    const jsonEntries = entries.filter((e) => e.name.toLowerCase().endsWith(".json"));
    const mediaSkipped = entries.length - jsonEntries.length;

    onProgress(5, `Indexed ${entries.length.toLocaleString()} files (${totalGB} GB). Skipping ${mediaSkipped.toLocaleString()} heavy media files!`);

    if (jsonEntries.length === 0) {
      throw new Error("No JSON files found. When requesting your download from Instagram, choose format: JSON (not HTML).");
    }

    // 1. PROFILE INFO
    onProgress(10, "Reading profile & account info...");
    const piEntry = findEntry(jsonEntries, "personal_information/personal_information/personal_information.json");
    const pi = await safeReadJSON(adapter, piEntry);
    const smd = pi?.profile_user?.[0]?.string_map_data || {};
    let myName = fix(smd?.Name?.value || "Instagram User");
    let myUsername = fix(smd?.Username?.value || "you");
    const myBio = fix(smd?.Bio?.value || "");

    // Profile photo (small image only, < 3 MB)
    let avatarDataUrl = "";
    const picUri = pi?.profile_user?.[0]?.media_map_data?.["Profile Photo"]?.uri || "";
    if (picUri) {
      const picEntry = findEntry(entries, picUri);
      if (picEntry && picEntry.uncompSize < 3 * 1024 * 1024) {
        try {
          const b = await adapter.readBytes(picEntry);
          avatarDataUrl = bytesToDataUrl(b, guessMime(picEntry.name));
        } catch {}
      }
    }

    // Fallback: guess username from zip entry prefix if missing
    if (myUsername === "you") {
      const sample = entries[0]?.name || "";
      const m = sample.match(/instagram-([^-]+)-/i);
      if (m) myUsername = m[1];
    }

    // 2. FOLLOWERS / FOLLOWING / BLOCKED / RESTRICTED / CLOSE FRIENDS
    onProgress(18, "Analyzing followers, following & frenemies...");
    const followers = new Set();
    const folEntries = jsonEntries.filter((e) =>
      /connections\/followers_and_following\/followers_\d+\.json$/i.test(e.name)
    );
    for (const fe of folEntries) {
      const raw = (await safeReadJSON(adapter, fe)) || [];
      if (Array.isArray(raw)) {
        for (const item of raw) {
          for (const s of item?.string_list_data || []) {
            if (s?.value) followers.add(fix(s.value).toLowerCase());
          }
        }
      }
    }

    const fngEntry = findEntry(jsonEntries, "connections/followers_and_following/following.json");
    const fngRaw = (await safeReadJSON(adapter, fngEntry))?.relationships_following || [];
    const following = new Set();
    for (const item of fngRaw) {
      if (item?.title) following.add(fix(item.title).toLowerCase());
      else {
        for (const s of item?.string_list_data || []) {
          if (s?.value) following.add(fix(s.value).toLowerCase());
        }
      }
    }

    let mutualsCount = 0;
    for (const u of followers) if (following.has(u)) mutualsCount++;

    const blockedList = parseProfileList(await safeReadJSON(adapter, findEntry(jsonEntries, "blocked_profiles.json")));
    const restrictedList = parseProfileList(await safeReadJSON(adapter, findEntry(jsonEntries, "restricted_profiles.json")));
    const unfollowedList = parseProfileList(await safeReadJSON(adapter, findEntry(jsonEntries, "recently_unfollowed_profiles.json")));
    const closeFriendsList = parseProfileList(await safeReadJSON(adapter, findEntry(jsonEntries, "close_friends.json")));
    const pendingReqList = parseProfileList(await safeReadJSON(adapter, findEntry(jsonEntries, "pending_follow_requests.json")));
    const recentReqList = parseProfileList(await safeReadJSON(adapter, findEntry(jsonEntries, "recent_follow_requests.json")));

    // 3. SEARCHES
    onProgress(24, "Checking recent searches...");
    const psRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "profile_searches.json")))?.searches_user || [];
    const profileSearches = psRaw.map((item) => {
      const ts = item?.string_list_data?.[0]?.timestamp || 0;
      return { username: fix(item.title || ""), date: fmtDateTime(ts), timestamp: ts };
    });

    const wsRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "word_or_phrase_searches.json")))?.searches_keyword || [];
    const wordSearches = wsRaw.map((item) => {
      const s = item?.string_map_data || {};
      const ts = s?.Time?.timestamp || 0;
      return { query: fix(s?.Search?.value || ""), date: fmtDateTime(ts), timestamp: ts };
    });

    // 4. DM INBOX THREADS (group message_1.json, message_2.json by folder)
    const threadMap = new Map();
    for (const e of jsonEntries) {
      const m = e.name.match(/messages\/inbox\/([^/]+)\/(message_\d+\.json)$/i);
      if (m) {
        const folder = m[1];
        if (!threadMap.has(folder)) threadMap.set(folder, []);
        threadMap.get(folder).push(e);
      }
    }

    const threadFolders = [...threadMap.keys()];
    const threadStats = [];
    let totalMsgsAll = 0, totalMsgsSent = 0, totalMsgsRecv = 0;
    let totalReelsSent = 0, totalReelsRecv = 0;
    let totalWordsSent = 0, totalWordsRecv = 0;
    let totalPhotosSent = 0, totalAudioSent = 0, totalAudioRecv = 0;
    let totalReactions = 0, skullReacts = 0, cryReacts = 0;
    let lateNightCount = 0;

    const reactionCounter = new Map();
    const emojiCounter = new Map();
    const slangCounter = new Map();
    const reelOwnersSent = new Map();
    const hourlyDm = new Array(24).fill(0);
    const weekdayHourDm = Array.from({ length: 7 }, () => new Array(24).fill(0));
    const monthlyDm = new Map();

    // Detect if sender matches user
    const meNames = new Set([myName.toLowerCase(), myUsername.toLowerCase()]);

    for (let ti = 0; ti < threadFolders.length; ti++) {
      if (ti % 10 === 0 || ti === threadFolders.length - 1) {
        const pct = 26 + Math.round((ti / Math.max(1, threadFolders.length)) * 34);
        onProgress(pct, `Scanning DM threads (${ti + 1}/${threadFolders.length})...`);
        await new Promise((r) => setTimeout(r, 0)); // keep UI responsive
      }

      const folder = threadFolders[ti];
      const files = threadMap.get(folder).sort((a, b) => a.name.localeCompare(b.name));
      let participants = [];
      let title = folder;
      const messages = [];

      for (const fe of files) {
        const d = await safeReadJSON(adapter, fe);
        if (!d) continue;
        if (!participants.length && Array.isArray(d.participants)) {
          participants = d.participants.map((p) => fix(p.name || ""));
          title = fix(d.title || folder);
        }
        if (Array.isArray(d.messages)) {
          for (const msg of d.messages) messages.push(msg);
        }
      }

      if (!messages.length) continue;

      const isGroup = participants.length > 2;
      const others = participants.filter((p) => !meNames.has(p.toLowerCase()));
      const displayName = isGroup ? title : (others[0] || title);

      messages.sort((a, b) => (a.timestamp_ms || 0) - (b.timestamp_ms || 0));

      let tSent = 0, tRecv = 0, tReelsSent = 0, tReelsRecv = 0;
      let tWordsSent = 0, tWordsRecv = 0, tPhotosSent = 0;
      let tAudioSent = 0, tAudioRecv = 0, tLate = 0;
      let myFirst = 0, theirFirst = 0, myDouble = 0, theirDouble = 0;
      let myReplySum = 0, myReplyCnt = 0, theirReplySum = 0, theirReplyCnt = 0;
      let prevSenderMe = null, prevTs = null, consecMe = 0, consecThem = 0;

      for (const m of messages) {
        const sender = fix(m.sender_name || "");
        const isMe = meNames.has(sender.toLowerCase());
        const tsMs = m.timestamp_ms || 0;
        const dt = tsMs ? new Date(tsMs) : null;

        totalMsgsAll++;
        if (dt) {
          const hr = dt.getHours();
          hourlyDm[hr]++;
          weekdayHourDm[dt.getDay()][hr]++;
          const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
          inc(monthlyDm, ym);
          if (hr >= 1 && hr < 4) {
            lateNightCount++;
            tLate++;
          }
        }

        const content = fix(m.content || "");
        const share = m.share || {};
        const link = typeof share.link === "string" ? share.link : "";
        const isReel = link.includes("/reel/") || link.includes("/reels/");
        const isPlaceholder =
          content.endsWith("sent an attachment.") ||
          content.startsWith("Reacted ") ||
          content.startsWith("Liked a message");

        if (content && !isPlaceholder && !m.audio_files && !m.photos) {
          const words = content.trim().split(/\s+/).length;
          if (isMe) {
            tWordsSent += words;
            totalWordsSent += words;
            const ems = content.match(EMOJI_RE);
            if (ems) {
              for (const ch of ems) inc(emojiCounter, ch);
            }
            const ws = content.toLowerCase().match(WORD_RE);
            if (ws) {
              for (const w of ws) if (SLANG_WORDS.has(w)) inc(slangCounter, w);
            }
          } else {
            tWordsRecv += words;
            totalWordsRecv += words;
          }
        }

        if (isMe) {
          tSent++;
          totalMsgsSent++;
          if (isReel) {
            tReelsSent++;
            totalReelsSent++;
            if (share.original_content_owner) inc(reelOwnersSent, fix(share.original_content_owner));
          }
          if (Array.isArray(m.photos)) {
            tPhotosSent += m.photos.length;
            totalPhotosSent += m.photos.length;
          }
          if (Array.isArray(m.audio_files)) {
            tAudioSent += m.audio_files.length;
            totalAudioSent += m.audio_files.length;
          }
        } else {
          tRecv++;
          totalMsgsRecv++;
          if (isReel) {
            tReelsRecv++;
            totalReelsRecv++;
          }
          if (Array.isArray(m.audio_files)) {
            tAudioRecv += m.audio_files.length;
            totalAudioRecv += m.audio_files.length;
          }
        }

        if (Array.isArray(m.reactions)) {
          for (const r of m.reactions) {
            totalReactions++;
            const actor = fix(r.actor || "");
            const em = fix(r.reaction || "");
            if (meNames.has(actor.toLowerCase())) {
              inc(reactionCounter, em);
              if (em.includes("💀")) skullReacts++;
              if (em.includes("😭")) cryReacts++;
            }
          }
        }

        if (!isGroup && tsMs) {
          const gapMin = prevTs !== null ? (tsMs - prevTs) / 60000 : 99999;
          if (gapMin > 360) {
            if (isMe) myFirst++;
            else theirFirst++;
            consecMe = isMe ? 1 : 0;
            consecThem = isMe ? 0 : 1;
          } else if (prevSenderMe !== null) {
            if (isMe && !prevSenderMe && gapMin > 0.05 && gapMin < 720) {
              myReplySum += gapMin;
              myReplyCnt++;
            } else if (!isMe && prevSenderMe && gapMin > 0.05 && gapMin < 720) {
              theirReplySum += gapMin;
              theirReplyCnt++;
            }
            if (isMe && prevSenderMe) {
              consecMe++;
              if (consecMe === 2) myDouble++;
            } else if (!isMe && !prevSenderMe) {
              consecThem++;
              if (consecThem === 2) theirDouble++;
            } else {
              consecMe = isMe ? 1 : 0;
              consecThem = isMe ? 0 : 1;
            }
          }
          prevSenderMe = isMe;
          prevTs = tsMs;
        }
      }

      const firstSec = Math.floor((messages[0].timestamp_ms || 0) / 1000);
      const lastSec = Math.floor((messages[messages.length - 1].timestamp_ms || 0) / 1000);
      const totalReelsT = tReelsSent + tReelsRecv;

      threadStats.push({
        name: displayName,
        folder,
        is_group: isGroup,
        participants: participants.length,
        total: messages.length,
        sent: tSent,
        recv: tRecv,
        reels_sent: tReelsSent,
        reels_recv: tReelsRecv,
        words_sent: tWordsSent,
        words_recv: tWordsRecv,
        photos_sent: tPhotosSent,
        audio_sent: tAudioSent,
        audio_recv: tAudioRecv,
        late_night: tLate,
        reel_pct: Number(((100 * totalReelsT) / Math.max(1, messages.length)).toFixed(1)),
        my_first: myFirst,
        their_first: theirFirst,
        my_double: myDouble,
        their_double: theirDouble,
        avg_my_reply_min: myReplyCnt ? Number((myReplySum / myReplyCnt).toFixed(1)) : null,
        avg_their_reply_min: theirReplyCnt ? Number((theirReplySum / theirReplyCnt).toFixed(1)) : null,
        first_date: fmtDate(firstSec),
        last_date: fmtDate(lastSec),
        msg_files: files.length,
        source_file: `messages/inbox/${folder}/message_1.json` + (files.length > 1 ? ` (+${files.length - 1})` : ""),
      });
    }

    threadStats.sort((a, b) => b.total - a.total);
    const dm1on1 = threadStats.filter((t) => !t.is_group);
    const dmGroups = threadStats.filter((t) => t.is_group);

    // 5. LIKED POSTS
    onProgress(68, "Analyzing liked posts & Reels...");
    const likedRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "likes/liked_posts.json"))) || [];
    const likedList = Array.isArray(likedRaw) ? likedRaw : (likedRaw.likes_media_likes || []);
    const likedOwners = new Map();
    const likedHashtags = new Map();
    let likedReels = 0;
    let likedStatic = 0;

    for (const item of likedList) {
      const urlLv = getLv(item, "URL");
      const url = urlLv?.value || "";
      if (url.includes("/reel/")) likedReels++;
      else likedStatic++;
      const ow = getOwnerFromLv(item) || fix(item.title || "");
      if (ow) inc(likedOwners, ow);
      for (const h of getHashtagsFromLv(item)) {
        if (h.length > 1) inc(likedHashtags, h);
      }
    }

    // 6. STORY LIKES & STORIES VIEWED
    onProgress(78, "Crunching story likes & scroll sessions...");
    const storyLikesRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "story_interactions/story_likes.json"))) || [];
    const storyLikeOwners = new Map();
    for (const item of Array.isArray(storyLikesRaw) ? storyLikesRaw : []) {
      const url = getLv(item, "URL")?.value || "";
      const m = url.match(/\/stories\/([^/]+)\//);
      if (m) inc(storyLikeOwners, m[1].toLowerCase());
    }

    const svRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "story_interactions/stories_viewed.json"))) || [];
    const svList = Array.isArray(svRaw) ? svRaw : [];
    const svTimestamps = [];
    const svWeekdayHour = Array.from({ length: 7 }, () => new Array(24).fill(0));
    let svReelsCount = 0;
    for (const item of svList) {
      const ts = item.timestamp || 0;
      if (ts) {
        svTimestamps.push(ts);
        const dt = new Date(ts * 1000);
        svWeekdayHour[dt.getDay()][dt.getHours()]++;
      }
      const url = getLv(item, "URL")?.value || "";
      if (url.includes("/reel/")) svReelsCount++;
    }

    // 7. VIDEOS WATCHED, POSTS VIEWED, ADS
    onProgress(86, "Measuring doomscrolling & ad profile...");
    const vwRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "ads_and_topics/videos_watched.json"))) || [];
    const pvRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "ads_and_topics/posts_viewed.json"))) || [];
    const adsRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "ads_and_topics/ads_viewed.json"))) || [];

    const allScrollTs = [
      ...svTimestamps,
      ...(Array.isArray(vwRaw) ? vwRaw.map((x) => x.timestamp || 0) : []),
      ...(Array.isArray(pvRaw) ? pvRaw.map((x) => x.timestamp || 0) : []),
    ]
      .filter(Boolean)
      .sort((a, b) => a - b);

    let longestSession = { duration_min: 0, count: 0, date: "N/A", start: "", end: "" };
    if (allScrollTs.length) {
      let sStart = allScrollTs[0], sPrev = allScrollTs[0], sCount = 1;
      const check = () => {
        const dur = Number(((sPrev - sStart) / 60).toFixed(1));
        if (dur > longestSession.duration_min && sCount >= 4) {
          longestSession = {
            duration_min: dur,
            count: sCount,
            date: new Date(sStart * 1000).toLocaleDateString("en-US", { month: "long", day: "2-digit", year: "numeric" }),
            start: new Date(sStart * 1000).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
            end: new Date(sPrev * 1000).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
          };
        }
      };
      for (let i = 1; i < allScrollTs.length; i++) {
        const t = allScrollTs[i];
        if (t - sPrev <= 900) {
          sPrev = t;
          sCount++;
        } else {
          check();
          sStart = t; sPrev = t; sCount = 1;
        }
      }
      check();
    }

    // Peak hour
    let bestD = 0, bestH = 21, bestV = -1;
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const v = weekdayHourDm[d][h] + svWeekdayHour[d][h];
        if (v > bestV) {
          bestV = v; bestD = d; bestH = h;
        }
      }
    }

    const totalScrollUnits = svList.length + (Array.isArray(vwRaw) ? vwRaw.length : 0) + (Array.isArray(pvRaw) ? pvRaw.length : 0) + likedReels;
    const scrollMeters = Number((totalScrollUnits * 0.14).toFixed(1));

    const otherCats = await safeReadJSON(adapter, findEntry(jsonEntries, "other_categories_used_to_reach_you.json"));
    const adCategories = [];
    for (const lv of otherCats?.label_values || []) {
      for (const v of lv?.vec || []) {
        if (v?.value) adCategories.push(fix(v.value));
      }
    }

    // 8. EGO, SAVED, REPOSTS, COMMENTS, THREADS, AI
    onProgress(93, "Finishing story insights & extras...");
    const storiesCreated = (await safeReadJSON(adapter, findEntry(jsonEntries, "your_instagram_activity/media/stories.json")))?.ig_stories || [];
    const deletedRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "recently_deleted_content.json"))) || [];
    const savedRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "saved/saved_posts.json"))) || [];
    const savedOwners = new Map();
    for (const s of Array.isArray(savedRaw) ? savedRaw : []) {
      const ow = getOwnerFromLv(s);
      if (ow) inc(savedOwners, ow);
    }
    const repostsRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "media/reposts.json"))) || [];
    const commentsRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "comments/post_comments_1.json"))) || [];
    const commentOwners = new Map();
    for (const c of Array.isArray(commentsRaw) ? commentsRaw : []) {
      const ow = fix(c?.string_map_data?.["Media Owner"]?.value || "");
      if (ow) inc(commentOwners, ow);
    }

    const siRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "past_instagram_insights/stories.json")))?.organic_insights_stories || [];
    let totalImp = 0, totalReplies = 0, topStoryViews = 0, topStoryTitle = "Untitled Story";
    for (const st of siRaw) {
      const s = st?.string_map_data || {};
      const imp = parseInt(String(s?.Impressions?.value || "0").replace(/\D/g, ""), 10) || 0;
      const rep = parseInt(String(s?.Replies?.value || "0").replace(/\D/g, ""), 10) || 0;
      totalImp += imp;
      totalReplies += rep;
      if (imp > topStoryViews) {
        topStoryViews = imp;
        topStoryTitle = fix(st?.media_map_data?.["Media Thumbnail"]?.title || "") || "Untitled Story";
      }
    }

    const aiRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "messages/ai_conversations.json"))) || [];
    const tvRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "threads/threads_viewed.json"))) || [];
    const pollsRaw = (await safeReadJSON(adapter, findEntry(jsonEntries, "story_interactions/polls.json"))) || [];

    // Besties & One-Sided Crush
    const bestieScore = new Map();
    for (const [u, c] of storyLikeOwners) bestieScore.set(u, (bestieScore.get(u) || 0) + c * 3);
    for (const [u, c] of likedOwners) bestieScore.set(u.toLowerCase(), (bestieScore.get(u.toLowerCase()) || 0) + c);
    for (const [u, c] of commentOwners) bestieScore.set(u.toLowerCase(), (bestieScore.get(u.toLowerCase()) || 0) + c * 4);
    const unofficialBesties = [...bestieScore.entries()]
      .filter(([u]) => u !== myUsername.toLowerCase())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([u, sc]) => ({
        username: u,
        score: sc,
        story_likes: storyLikeOwners.get(u) || 0,
        post_likes: likedOwners.get(u) || 0,
        comments: commentOwners.get(u) || 0,
      }));

    const oneSidedLikes = [...storyLikeOwners.entries()]
      .filter(([u]) => !followers.has(u) && u !== myUsername.toLowerCase())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([u, c]) => ({
        username: u,
        story_likes: c,
        post_likes: likedOwners.get(u) || 0,
        follows_you: false,
      }));

    // Voice note duration estimate (~8s/sent clip since we skip reading heavy audio blobs in-browser)
    const estSentMin = Number(((totalAudioSent * 24) / 60).toFixed(1));
    const estRecvMin = Number(((totalAudioRecv * 12) / 60).toFixed(1));

    const monthlyArr = [...monthlyDm.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-12)
      .map(([month, count]) => ({ month, count }));

    onProgress(100, "Wrapped ready!");

    return {
      profile: {
        name: myName,
        username: myUsername,
        bio: myBio,
        avatar: avatarDataUrl,
        followers: followers.size,
        following: following.size,
        mutuals: mutualsCount,
        not_following_back: Math.max(0, following.size - mutualsCount),
        year: new Date().getFullYear(),
        archive_gb: totalGB,
        media_skipped: mediaSkipped,
      },
      dms: {
        total_threads: threadStats.length,
        total_1on1: dm1on1.length,
        total_groups: dmGroups.length,
        total_messages: totalMsgsAll,
        messages_sent: totalMsgsSent,
        messages_received: totalMsgsRecv,
        reels_sent: totalReelsSent,
        reels_received: totalReelsRecv,
        words_sent: totalWordsSent,
        words_received: totalWordsRecv,
        photos_sent: totalPhotosSent,
        audio_sent: totalAudioSent,
        audio_received: totalAudioRecv,
        voice_note_minutes_sent: estSentMin,
        voice_note_minutes_recv: estRecvMin,
        voice_notes_estimated: true,
        total_reactions: totalReactions,
        skull_reactions: skullReacts,
        cry_reactions: cryReacts,
        top_reactions: topN(reactionCounter, 5, "emoji"),
        top_emojis: topN(emojiCounter, 6, "emoji"),
        top_slang: topN(slangCounter, 8, "word"),
        late_night_count: lateNightCount,
        late_night_pct: Number(((100 * lateNightCount) / Math.max(1, totalMsgsAll)).toFixed(1)),
        hourly_activity: hourlyDm,
        monthly_activity: monthlyArr,
        top_1on1: dm1on1.slice(0, 10),
        top_groups: dmGroups.slice(0, 5),
        top_reel_creators_shared: topN(reelOwnersSent, 5, "username"),
      },
      obsession: {
        profile_searches: profileSearches,
        word_searches: wordSearches,
        blocked: blockedList,
        restricted: restrictedList,
        recently_unfollowed: unfollowedList,
        top_story_likes: topN(storyLikeOwners, 6, "username"),
        total_story_likes: Array.isArray(storyLikesRaw) ? storyLikesRaw.length : 0,
        one_sided_likes: oneSidedLikes,
        unofficial_besties: unofficialBesties,
        pending_follow_requests: pendingReqList.length,
        recent_follow_requests: recentReqList.length,
      },
      doomscroll: {
        stories_viewed_file_total: svList.length,
        stories_viewed_actually_reels: svReelsCount,
        videos_watched: Array.isArray(vwRaw) ? vwRaw.length : 0,
        posts_viewed: Array.isArray(pvRaw) ? pvRaw.length : 0,
        liked_posts_total: likedList.length,
        liked_reels: likedReels,
        liked_static_posts: likedStatic,
        scroll_meters: scrollMeters,
        scroll_eiffel_towers: Number((scrollMeters / 330).toFixed(2)),
        scroll_burj_khalifas: Number((scrollMeters / 828).toFixed(2)),
        scroll_everest_pct: Number(((scrollMeters / 8849) * 100).toFixed(1)),
        longest_session: longestSession,
        peak_hour_day: WEEKDAYS[bestD],
        peak_hour_time: fmtHour(bestH),
        peak_hour_events: Math.max(0, bestV),
        ads_viewed: Array.isArray(adsRaw) ? adsRaw.length : 0,
        ad_categories: adCategories,
        top_liked_creators: topN(likedOwners, 6, "username"),
        top_liked_hashtags: topN(likedHashtags, 8, "tag"),
      },
      ego: {
        stories_posted: Array.isArray(storiesCreated) ? storiesCreated.length : 0,
        recently_deleted: Array.isArray(deletedRaw) ? deletedRaw.length : 0,
        close_friends_count: closeFriendsList.length,
        total_story_impressions: totalImp,
        total_story_replies: totalReplies,
        top_story_views: topStoryViews,
        top_story_title: topStoryTitle,
        comments_made: Array.isArray(commentsRaw) ? commentsRaw.length : 0,
        saved_posts: Array.isArray(savedRaw) ? savedRaw.length : 0,
        top_saved_creators: topN(savedOwners, 5, "username"),
        reposts: Array.isArray(repostsRaw) ? repostsRaw.length : 0,
        polls_voted: Array.isArray(pollsRaw) ? pollsRaw.length : 0,
        ai_conversations: Array.isArray(aiRaw) ? aiRaw.length : 0,
        threads_viewed: Array.isArray(tvRaw) ? tvRaw.length : Object.values(tvRaw || {}).reduce((a, v) => a + (Array.isArray(v) ? v.length : 0), 0),
      },
    };
  }

  // Demo Dataset (Biseol/Fizz swapped @solez.ai preview)
  function getDemoData() {
    return {
  "profile": {
    "name": "Samin Yeasar",
    "username": "solez.ai",
    "bio": "Co-Founder & CTO @ MentorMind\nEmbedded Systems, Web Dev\n#APICTA'26 🇮🇩 #ICSC'25'26 🇺🇸  \n#FIRO 🇮🇹 Roufian, BGB Awardee\nCo-President @fa.lschen.rouf.bgb",
    "avatar": "",
    "followers": 157,
    "following": 870,
    "mutuals": 100,
    "not_following_back": 770,
    "fans": 57,
    "year": 2026,
    "export_date": "Dec 29, 2026",
    "source": "personal_information.json, followers_1.json, following.json",
    "archive_gb": "demo",
    "media_skipped": 0
  },
  "dms": {
    "total_threads": 234,
    "total_1on1": 229,
    "total_groups": 5,
    "total_messages": 48424,
    "messages_sent": 25816,
    "messages_received": 22608,
    "reels_sent": 1131,
    "reels_received": 1357,
    "words_sent": 81417,
    "words_received": 73405,
    "photos_sent": 883,
    "audio_sent": 15,
    "audio_received": 64,
    "voice_note_minutes_sent": 6.2,
    "voice_note_minutes_recv": 13.1,
    "longest_voice_note": {
      "duration": 105.6,
      "thread": "STAPLER",
      "sender_is_me": false,
      "date": "Aug 12, 2026",
      "file": "4664195563862488.mp4"
    },
    "total_reactions": 2144,
    "skull_reactions": 0,
    "cry_reactions": 0,
    "top_reactions": [
      {
        "emoji": "❤",
        "count": 1155
      },
      {
        "emoji": "👍",
        "count": 5
      },
      {
        "emoji": "🎀",
        "count": 3
      },
      {
        "emoji": "🕋",
        "count": 1
      }
    ],
    "top_emojis": [
      {
        "emoji": "😭",
        "count": 785
      },
      {
        "emoji": "🥀",
        "count": 106
      },
      {
        "emoji": "🔥",
        "count": 84
      },
      {
        "emoji": "👍",
        "count": 83
      },
      {
        "emoji": "💔",
        "count": 79
      },
      {
        "emoji": "🙏",
        "count": 35
      }
    ],
    "top_slang": [
      {
        "word": "bro",
        "count": 1104
      },
      {
        "word": "lol",
        "count": 339
      },
      {
        "word": "fr",
        "count": 316
      },
      {
        "word": "yeah",
        "count": 206
      },
      {
        "word": "ikr",
        "count": 192
      },
      {
        "word": "idk",
        "count": 179
      },
      {
        "word": "omg",
        "count": 165
      },
      {
        "word": "nah",
        "count": 157
      }
    ],
    "late_night_count": 1209,
    "late_night_pct": 2.5,
    "hourly_activity": [
      1800,
      974,
      214,
      21,
      41,
      57,
      345,
      505,
      446,
      1084,
      1750,
      1424,
      2599,
      2296,
      3002,
      2707,
      3063,
      3906,
      3577,
      2462,
      3511,
      4707,
      4250,
      3683
    ],
    "monthly_activity": [
      {
        "month": "2026-01",
        "count": 1
      },
      {
        "month": "2026-02",
        "count": 98
      },
      {
        "month": "2026-03",
        "count": 872
      },
      {
        "month": "2026-04",
        "count": 1781
      },
      {
        "month": "2026-05",
        "count": 3889
      },
      {
        "month": "2026-06",
        "count": 2978
      },
      {
        "month": "2026-07",
        "count": 7132
      },
      {
        "month": "2026-08",
        "count": 5880
      },
      {
        "month": "2026-09",
        "count": 4331
      },
      {
        "month": "2026-10",
        "count": 4734
      },
      {
        "month": "2026-11",
        "count": 6143
      },
      {
        "month": "2026-12",
        "count": 10585
      }
    ],
    "top_1on1": [
      {
        "name": "Biseol",
        "folder": "biseol_1473989157987359",
        "is_group": false,
        "participants": 2,
        "total": 13336,
        "sent": 7931,
        "recv": 5405,
        "reels_sent": 454,
        "reels_recv": 329,
        "words_sent": 25252,
        "words_recv": 17047,
        "photos_sent": 278,
        "audio_sent": 0,
        "audio_recv": 1,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 50,
        "reel_pct": 5.9,
        "my_first": 137,
        "their_first": 179,
        "my_double": 1967,
        "their_double": 1232,
        "avg_my_reply_min": 17.5,
        "avg_their_reply_min": 13.8,
        "first_date": "Nov 24, 2026",
        "last_date": "Dec 30, 2026",
        "msg_files": 2,
        "source_file": "messages/inbox/biseol_1473989157987359/message_1.json (+1)"
      },
      {
        "name": "𝖋𝖎𝖟𝖟𝖿 𝗋 𝗈 𝗓 𝖾",
        "folder": "fizzfroze_18040333634764990",
        "is_group": false,
        "participants": 2,
        "total": 11933,
        "sent": 6076,
        "recv": 5857,
        "reels_sent": 82,
        "reels_recv": 199,
        "words_sent": 18433,
        "words_recv": 13611,
        "photos_sent": 286,
        "audio_sent": 0,
        "audio_recv": 1,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 16,
        "reel_pct": 2.4,
        "my_first": 6,
        "their_first": 24,
        "my_double": 1595,
        "their_double": 1461,
        "avg_my_reply_min": 7.6,
        "avg_their_reply_min": 3.9,
        "first_date": "Feb 26, 2026",
        "last_date": "Dec 30, 2026",
        "msg_files": 2,
        "source_file": "messages/inbox/fizzfroze_18040333634764990/message_1.json (+1)"
      },
      {
        "name": "Ridh Wo",
        "folder": "ridhwo_17864322933609987",
        "is_group": false,
        "participants": 2,
        "total": 2720,
        "sent": 1306,
        "recv": 1414,
        "reels_sent": 57,
        "reels_recv": 198,
        "words_sent": 4583,
        "words_recv": 3811,
        "photos_sent": 28,
        "audio_sent": 10,
        "audio_recv": 19,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 275,
        "reel_pct": 9.4,
        "my_first": 44,
        "their_first": 115,
        "my_double": 333,
        "their_double": 360,
        "avg_my_reply_min": 22.4,
        "avg_their_reply_min": 17.5,
        "first_date": "Mar 27, 2026",
        "last_date": "Dec 28, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/ridhwo_17864322933609987/message_1.json"
      },
      {
        "name": "pranniga",
        "folder": "pranniga_17845755399609987",
        "is_group": false,
        "participants": 2,
        "total": 1977,
        "sent": 1074,
        "recv": 903,
        "reels_sent": 131,
        "reels_recv": 141,
        "words_sent": 2238,
        "words_recv": 1636,
        "photos_sent": 36,
        "audio_sent": 0,
        "audio_recv": 0,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 139,
        "reel_pct": 13.8,
        "my_first": 118,
        "their_first": 119,
        "my_double": 263,
        "their_double": 223,
        "avg_my_reply_min": 26.5,
        "avg_their_reply_min": 38.8,
        "first_date": "Feb 09, 2026",
        "last_date": "Dec 30, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/pranniga_17845755399609987/message_1.json"
      },
      {
        "name": "azmain ahmed ayaan",
        "folder": "azmainahmedayaan_17858483364609987",
        "is_group": false,
        "participants": 2,
        "total": 1601,
        "sent": 882,
        "recv": 719,
        "reels_sent": 19,
        "reels_recv": 19,
        "words_sent": 3570,
        "words_recv": 3642,
        "photos_sent": 35,
        "audio_sent": 1,
        "audio_recv": 2,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 5,
        "reel_pct": 2.4,
        "my_first": 42,
        "their_first": 43,
        "my_double": 230,
        "their_double": 153,
        "avg_my_reply_min": 10.8,
        "avg_their_reply_min": 7.8,
        "first_date": "Feb 18, 2026",
        "last_date": "Dec 23, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/azmainahmedayaan_17858483364609987/message_1.json"
      },
      {
        "name": "cheeseburgers",
        "folder": "cheeseburgers_4379694065677486",
        "is_group": false,
        "participants": 2,
        "total": 1489,
        "sent": 949,
        "recv": 540,
        "reels_sent": 36,
        "reels_recv": 0,
        "words_sent": 2808,
        "words_recv": 2261,
        "photos_sent": 27,
        "audio_sent": 0,
        "audio_recv": 0,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 1,
        "reel_pct": 2.4,
        "my_first": 15,
        "their_first": 16,
        "my_double": 258,
        "their_double": 99,
        "avg_my_reply_min": 4.2,
        "avg_their_reply_min": 11.9,
        "first_date": "Jul 11, 2026",
        "last_date": "Aug 23, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/cheeseburgers_4379694065677486/message_1.json"
      },
      {
        "name": "shvyaannn",
        "folder": "shvyaannn_17901011574319994",
        "is_group": false,
        "participants": 2,
        "total": 1425,
        "sent": 744,
        "recv": 681,
        "reels_sent": 75,
        "reels_recv": 7,
        "words_sent": 1708,
        "words_recv": 1594,
        "photos_sent": 19,
        "audio_sent": 0,
        "audio_recv": 1,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 43,
        "reel_pct": 5.8,
        "my_first": 72,
        "their_first": 95,
        "my_double": 200,
        "their_double": 165,
        "avg_my_reply_min": 18.0,
        "avg_their_reply_min": 24.7,
        "first_date": "Mar 09, 2026",
        "last_date": "Dec 29, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/shvyaannn_17901011574319994/message_1.json"
      },
      {
        "name": "Ani",
        "folder": "ani_17845755702609987",
        "is_group": false,
        "participants": 2,
        "total": 1318,
        "sent": 727,
        "recv": 591,
        "reels_sent": 51,
        "reels_recv": 75,
        "words_sent": 2072,
        "words_recv": 1418,
        "photos_sent": 19,
        "audio_sent": 2,
        "audio_recv": 7,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 45,
        "reel_pct": 9.6,
        "my_first": 75,
        "their_first": 90,
        "my_double": 192,
        "their_double": 129,
        "avg_my_reply_min": 22.4,
        "avg_their_reply_min": 18.2,
        "first_date": "Feb 13, 2026",
        "last_date": "Dec 30, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/ani_17845755702609987/message_1.json"
      },
      {
        "name": "Rasel Kabir",
        "folder": "raselkabir_17861267838609987",
        "is_group": false,
        "participants": 2,
        "total": 874,
        "sent": 517,
        "recv": 357,
        "reels_sent": 65,
        "reels_recv": 14,
        "words_sent": 1136,
        "words_recv": 945,
        "photos_sent": 12,
        "audio_sent": 0,
        "audio_recv": 0,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 25,
        "reel_pct": 9.0,
        "my_first": 82,
        "their_first": 34,
        "my_double": 127,
        "their_double": 80,
        "avg_my_reply_min": 32.3,
        "avg_their_reply_min": 17.9,
        "first_date": "Mar 09, 2026",
        "last_date": "Dec 20, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/raselkabir_17861267838609987/message_1.json"
      },
      {
        "name": "Swatantra Priyana",
        "folder": "swatantrapriyana_17937144468214895",
        "is_group": false,
        "participants": 2,
        "total": 859,
        "sent": 439,
        "recv": 420,
        "reels_sent": 37,
        "reels_recv": 48,
        "words_sent": 1044,
        "words_recv": 1370,
        "photos_sent": 20,
        "audio_sent": 0,
        "audio_recv": 0,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 6,
        "reel_pct": 9.9,
        "my_first": 33,
        "their_first": 60,
        "my_double": 118,
        "their_double": 91,
        "avg_my_reply_min": 16.2,
        "avg_their_reply_min": 28.7,
        "first_date": "May 07, 2026",
        "last_date": "Dec 22, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/swatantrapriyana_17937144468214895/message_1.json"
      }
    ],
    "top_groups": [
      {
        "name": "Conrad",
        "folder": "conrad_1383347460552972",
        "is_group": true,
        "participants": 5,
        "total": 295,
        "sent": 33,
        "recv": 262,
        "reels_sent": 0,
        "reels_recv": 0,
        "words_sent": 197,
        "words_recv": 2608,
        "photos_sent": 0,
        "audio_sent": 0,
        "audio_recv": 0,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 13,
        "reel_pct": 0.0,
        "my_first": 0,
        "their_first": 0,
        "my_double": 0,
        "their_double": 0,
        "avg_my_reply_min": null,
        "avg_their_reply_min": null,
        "first_date": "Sep 09, 2026",
        "last_date": "Sep 17, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/conrad_1383347460552972/message_1.json"
      },
      {
        "name": "Jody-Kun and 𝖋𝖎𝖟𝖟𝖿 𝗋 𝗈 𝗓 𝖾",
        "folder": "jodykunandfizzfroze_978792264780147",
        "is_group": true,
        "participants": 3,
        "total": 104,
        "sent": 25,
        "recv": 79,
        "reels_sent": 0,
        "reels_recv": 0,
        "words_sent": 75,
        "words_recv": 203,
        "photos_sent": 0,
        "audio_sent": 0,
        "audio_recv": 0,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 0,
        "reel_pct": 0.0,
        "my_first": 0,
        "their_first": 0,
        "my_double": 0,
        "their_double": 0,
        "avg_my_reply_min": null,
        "avg_their_reply_min": null,
        "first_date": "Jun 11, 2026",
        "last_date": "Jun 12, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/jodykunandfizzfroze_978792264780147/message_1.json"
      },
      {
        "name": "Homeless_Blinks 02",
        "folder": "homeless_blinks02_1506704077248709",
        "is_group": true,
        "participants": 4,
        "total": 76,
        "sent": 29,
        "recv": 47,
        "reels_sent": 0,
        "reels_recv": 0,
        "words_sent": 92,
        "words_recv": 105,
        "photos_sent": 0,
        "audio_sent": 0,
        "audio_recv": 0,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 0,
        "reel_pct": 0.0,
        "my_first": 0,
        "their_first": 0,
        "my_double": 0,
        "their_double": 0,
        "avg_my_reply_min": null,
        "avg_their_reply_min": null,
        "first_date": "Jul 14, 2026",
        "last_date": "Jul 14, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/homeless_blinks02_1506704077248709/message_1.json"
      },
      {
        "name": "Instagram User and sourothecoolllll2",
        "folder": "instagramuserandsourothecoolllll2_2992794077746771",
        "is_group": true,
        "participants": 3,
        "total": 45,
        "sent": 24,
        "recv": 21,
        "reels_sent": 0,
        "reels_recv": 0,
        "words_sent": 48,
        "words_recv": 44,
        "photos_sent": 0,
        "audio_sent": 0,
        "audio_recv": 0,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 0,
        "reel_pct": 0.0,
        "my_first": 0,
        "their_first": 0,
        "my_double": 0,
        "their_double": 0,
        "avg_my_reply_min": null,
        "avg_their_reply_min": null,
        "first_date": "Nov 08, 2026",
        "last_date": "Nov 08, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/instagramuserandsourothecoolllll2_2992794077746771/message_1.json"
      },
      {
        "name": "RESOR Spam GC",
        "folder": "resorspamgc_29797408266518658",
        "is_group": true,
        "participants": 10,
        "total": 35,
        "sent": 3,
        "recv": 32,
        "reels_sent": 0,
        "reels_recv": 1,
        "words_sent": 8,
        "words_recv": 116,
        "photos_sent": 0,
        "audio_sent": 0,
        "audio_recv": 0,
        "skull_react": 0,
        "cry_react": 0,
        "late_night": 0,
        "reel_pct": 2.9,
        "my_first": 0,
        "their_first": 0,
        "my_double": 0,
        "their_double": 0,
        "avg_my_reply_min": null,
        "avg_their_reply_min": null,
        "first_date": "Nov 15, 2026",
        "last_date": "Nov 28, 2026",
        "msg_files": 1,
        "source_file": "messages/inbox/resorspamgc_29797408266518658/message_1.json"
      }
    ],
    "top_reel_creators_shared": [
      {
        "username": "rasel.kabi",
        "count": 39
      },
      {
        "username": "newton_academy_topsia",
        "count": 16
      },
      {
        "username": "viralmomnt",
        "count": 13
      },
      {
        "username": "mfut.official",
        "count": 12
      },
      {
        "username": "ridewzom",
        "count": 11
      }
    ],
    "source": "your_instagram_activity/messages/inbox/*/message_1.json (+ message_2.json)",
    "voice_notes_estimated": false
  },
  "obsession": {
    "profile_searches": [
      {
        "username": "miakhalifa",
        "date": "Dec 09, 2026 · 10:14 PM",
        "timestamp": 1796832863
      },
      {
        "username": "moon_m_rajib",
        "date": "Dec 10, 2026 · 05:24 PM",
        "timestamp": 1796901863
      },
      {
        "username": "this_is_zarif",
        "date": "Dec 18, 2026 · 06:15 PM",
        "timestamp": 1797596130
      },
      {
        "username": "ice__fizz",
        "date": "Dec 08, 2026 · 05:28 AM",
        "timestamp": 1796686139
      },
      {
        "username": "shvdzzz",
        "date": "Dec 09, 2026 · 10:19 PM",
        "timestamp": 1796833148
      },
      {
        "username": "apictaasiapacific",
        "date": "Dec 10, 2026 · 03:46 PM",
        "timestamp": 1796895983
      }
    ],
    "word_searches": [
      {
        "query": "Moon M. Rajib",
        "date": "Dec 10, 2026 · 07:18 AM",
        "timestamp": 1796865523
      },
      {
        "query": "Popular Japanese dance trend",
        "date": "Dec 04, 2026 · 10:07 PM",
        "timestamp": 1796400475
      },
      {
        "query": "car at 16",
        "date": "Dec 25, 2026 · 04:06 PM",
        "timestamp": 1798193173
      },
      {
        "query": "huss huss huss",
        "date": "Dec 10, 2026 · 01:45 PM",
        "timestamp": 1796888754
      },
      {
        "query": "sha",
        "date": "Dec 09, 2026 · 10:18 PM",
        "timestamp": 1796833128
      },
      {
        "query": "tech world",
        "date": "Dec 15, 2026 · 09:45 PM",
        "timestamp": 1797349500
      }
    ],
    "blocked": [
      {
        "username": "november.somber",
        "name": "november.somber",
        "date": "Dec 01, 2026",
        "timestamp": 1796145385
      },
      {
        "username": "mome.ntsbyme",
        "name": "🦅Sadman Hasan Safi 💥",
        "date": "Jul 23, 2026",
        "timestamp": 1784829343
      },
      {
        "username": "444mosahil",
        "name": "mo sahil 444@@@",
        "date": "Jul 10, 2026",
        "timestamp": 1783699677
      }
    ],
    "restricted": [
      {
        "username": "sunidhiii_singh",
        "name": "𝗦𝘂𝗻𝗶𝗱𝗵𝗶 𝗦𝗶𝗻𝗴𝗵",
        "date": "Nov 10, 2026",
        "timestamp": 1794311242
      },
      {
        "username": "carleythicks",
        "name": "Carleythick",
        "date": "Sep 19, 2026",
        "timestamp": 1789755249
      }
    ],
    "recently_unfollowed": [
      {
        "username": "_rihanayayayaa_",
        "name": "𝑟𝑖𝑟𝑖⋆",
        "date": "Dec 26, 2026",
        "timestamp": 1798297429
      },
      {
        "username": "ui.debbie",
        "name": "UI/UX DESIGNER | CONTENT CREATOR",
        "date": "Dec 20, 2026",
        "timestamp": 1797765137
      },
      {
        "username": "lm_editz01",
        "name": "LMGaming01",
        "date": "Dec 12, 2026",
        "timestamp": 1797080000
      },
      {
        "username": "raktingotdrunk",
        "name": "⛈️",
        "date": "Nov 18, 2026",
        "timestamp": 1794995890
      },
      {
        "username": "sunidhiii_singh",
        "name": "𝗦𝘂𝗻𝗶𝗱𝗵𝗶 𝗦𝗶𝗻𝗴𝗵",
        "date": "Nov 10, 2026",
        "timestamp": 1794311246
      },
      {
        "username": "bliselle_blink_",
        "name": "Biseol",
        "date": "Nov 08, 2026",
        "timestamp": 1794145179
      }
    ],
    "top_story_likes": [
      {
        "username": "ice__fizz",
        "count": 512
      },
      {
        "username": "ridhwojambil",
        "count": 76
      },
      {
        "username": "mentormind.bd",
        "count": 65
      },
      {
        "username": "hercloudss.araaa",
        "count": 64
      },
      {
        "username": "__twlightt__",
        "count": 53
      },
      {
        "username": "rasel.kabi",
        "count": 47
      }
    ],
    "total_story_likes": 1419,
    "one_sided_likes": [
      {
        "username": "avzarif",
        "story_likes": 29,
        "post_likes": 1,
        "follows_you": false
      },
      {
        "username": "roses_are_rosie",
        "story_likes": 22,
        "post_likes": 6,
        "follows_you": false
      },
      {
        "username": "greatstapler",
        "story_likes": 21,
        "post_likes": 0,
        "follows_you": false
      },
      {
        "username": "raktimgot",
        "story_likes": 18,
        "post_likes": 2,
        "follows_you": false
      },
      {
        "username": "jennierubyjane",
        "story_likes": 17,
        "post_likes": 3,
        "follows_you": false
      }
    ],
    "unofficial_besties": [
      {
        "username": "ice__fizz",
        "score": 1560,
        "story_likes": 512,
        "post_likes": 11,
        "comments": 6
      },
      {
        "username": "rasel.kabi",
        "score": 560,
        "story_likes": 47,
        "post_likes": 79,
        "comments": 85
      },
      {
        "username": "mentormind.bd",
        "score": 326,
        "story_likes": 65,
        "post_likes": 75,
        "comments": 14
      },
      {
        "username": "ridhwojambil",
        "score": 228,
        "story_likes": 76,
        "post_likes": 0,
        "comments": 0
      },
      {
        "username": "hercloudss.araaa",
        "score": 192,
        "story_likes": 64,
        "post_likes": 0,
        "comments": 0
      }
    ],
    "pending_follow_requests": 12,
    "recent_follow_requests": 20,
    "ghost_note": "Instagram's data export does not log who viewed your stories (only aggregate view counts & likes). Top non-following story-like targets are shown instead."
  },
  "doomscroll": {
    "stories_viewed_file_total": 3915,
    "stories_viewed_actually_reels": 3913,
    "videos_watched": 356,
    "posts_viewed": 304,
    "liked_posts_total": 10617,
    "liked_reels": 9526,
    "liked_static_posts": 1091,
    "scroll_meters": 1974.1,
    "scroll_eiffel_towers": 5.98,
    "scroll_burj_khalifas": 2.38,
    "scroll_everest_pct": 22.3,
    "longest_session": {
      "duration_min": 121.9,
      "count": 69,
      "date": "December 26, 2026",
      "start": "08:35 PM",
      "end": "10:37 PM"
    },
    "peak_hour_day": "Thursday",
    "peak_hour_time": "9:00 PM",
    "peak_hour_events": 1548,
    "ads_viewed": 45,
    "advertisers_tracking_you": 0,
    "ad_categories": [
      "Facebook access (mobile): all mobile devices",
      "Frequent international travellers",
      "Frequent travellers",
      "Mobile network or device users",
      "Owns: VIVO devices",
      "Potential mobile network or device change",
      "Recent mobile network or device change",
      "Wi-Fi Usage",
      "Relationship status: single",
      "Education level: High School (Not Completed)"
    ],
    "top_liked_creators": [
      {
        "username": "carterpcs_",
        "count": 127
      },
      {
        "username": "rasel.kabi",
        "count": 79
      },
      {
        "username": "mentormind.bd",
        "count": 75
      },
      {
        "username": "muhtadiiihh",
        "count": 43
      },
      {
        "username": "thefrontpagebd",
        "count": 36
      },
      {
        "username": "juiceditup",
        "count": 33
      }
    ],
    "top_liked_hashtags": [
      {
        "tag": "fyp",
        "count": 745
      },
      {
        "tag": "viral",
        "count": 552
      },
      {
        "tag": "reels",
        "count": 543
      },
      {
        "tag": "relatable",
        "count": 489
      },
      {
        "tag": "funny",
        "count": 401
      },
      {
        "tag": "ai",
        "count": 397
      },
      {
        "tag": "explore",
        "count": 384
      },
      {
        "tag": "tech",
        "count": 374
      }
    ],
    "hourly_reels_viewed": [
      190,
      124,
      31,
      11,
      0,
      11,
      52,
      133,
      93,
      20,
      42,
      72,
      155,
      214,
      229,
      257,
      196,
      322,
      373,
      259,
      238,
      281,
      384,
      228
    ],
    "hourly_likes": [
      821,
      622,
      149,
      14,
      1,
      4,
      27,
      121,
      338,
      258,
      379,
      280,
      392,
      709,
      710,
      680,
      665,
      700,
      521,
      485,
      721,
      701,
      665,
      654
    ]
  },
  "ego": {
    "stories_posted": 693,
    "posts_created": 3,
    "reels_created": 1,
    "recently_deleted": 4,
    "close_friends_count": 48,
    "close_friends_sample": [
      "ice__fizz",
      "afia.humayra10",
      "__twlightt__",
      "sourothecoolllll",
      "ar.ud.dho",
      "ridhwojambil",
      "radhuni_poka",
      "idk_biseol"
    ],
    "total_story_impressions": 43390,
    "total_story_reach": 0,
    "total_story_replies": 372,
    "top_story_views": 344,
    "top_story_title": "Am I too\nEarly?",
    "comments_made": 572,
    "top_commented_creators": [
      {
        "username": "rasel.kabi",
        "count": 85
      },
      {
        "username": "mentormind.bd",
        "count": 14
      },
      {
        "username": "nawshin_tabassum_trina",
        "count": 9
      },
      {
        "username": "banglishkhobor",
        "count": 9
      },
      {
        "username": "roufs_cupid_club",
        "count": 9
      }
    ],
    "saved_posts": 589,
    "top_saved_creators": [
      {
        "username": "simplifyinai",
        "count": 50
      },
      {
        "username": "techinsixty",
        "count": 21
      },
      {
        "username": "gittrend.io",
        "count": 17
      },
      {
        "username": "rapidlygrow.ai",
        "count": 12
      },
      {
        "username": "setupsai",
        "count": 8
      }
    ],
    "reposts": 862,
    "polls_voted": 37,
    "sliders_slid": 4,
    "questions_answered": 6,
    "ai_conversations": 8,
    "ai_messages": 0,
    "threads_viewed": 305,
    "threads_liked": 5
  }
};
  }

  global.IGParser = { analyzeExport, getDemoData };
})(window);
