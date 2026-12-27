import { Message, Persona, UserMask, Sticker, ScheduleItem, WorldBookEntry } from "./types";
import { Solar, Lunar } from 'lunar-javascript';
import { safeJsonParse, safeLoadFromStorage, getActiveConfig, normalizeBaseUrl, apiFetch, apiChatCompletions, ApiError, waitForRateSlot, type AppConfig } from './safeStorage';
import type { RegexScript } from './types';
import { buildRegionTimeContext, type Region } from './holidays';
import { normalizeStickersInText } from './InteractiveStickers';
import { isNovelAIEnabled } from './novelaiService';

// ============================================================
// DEMO MODE: Mock responses when no API config is available
// ============================================================
const DEMO_RESPONSES: string[] = [
    "嗯…我刚在想你呢，没想到你就发消息过来了～",
    "哈哈好的好的，你说得对呢",
    "今天天气真不错，你有什么打算吗？",
    "我最近在看一部新剧，超好看的！",
    "你别说了，我都快笑死了 😂",
    "嗯嗯，我知道了，待会儿回复你～",
    "说实话…我有点想你了",
    "哦？然后呢然后呢，快继续说！",
    "好吧好吧，听你的～",
    "你今天吃了什么好吃的？",
    "我刚下班，好累啊…不过看到你的消息就开心了",
    "这样啊，那确实挺有意思的",
    "你等一下哦，我去倒杯水～",
    "嘿嘿，被你发现了",
    "其实我一直想跟你说…算了下次吧",
    "晚上要不要一起看电影？",
    "你太有趣了吧哈哈哈",
    "好好好，我错了还不行嘛～",
    "真的假的？！这也太巧了吧",
    "嗯，我懂你的意思，放心吧",
];

function getDemoReply(_personaName: string, _lastMsg?: string): string {
    const idx = Math.floor(Math.random() * DEMO_RESPONSES.length);
    return DEMO_RESPONSES[idx];
}

const DEMO_NEARBY: any[] = [
    { name: "林悦", signature: "音乐是灵魂的语言 🎵", distance: "1.2km", gender: "女", age: 22, avatar: "https://i.pravatar.cc/150?img=1", desc: "一个喜欢弹吉他的女孩，经常在公园里即兴演奏" },
    { name: "陈默", signature: "代码改变世界", distance: "0.8km", gender: "男", age: 25, avatar: "https://i.pravatar.cc/150?img=3", desc: "程序员，白天写代码晚上打游戏，偶尔也会文艺一下" },
    { name: "苏晚", signature: "深夜食堂主理人 🍜", distance: "2.1km", gender: "女", age: 28, avatar: "https://i.pravatar.cc/150?img=5", desc: "开了一家深夜食堂，用食物治愈每一个夜归人" },
    { name: "叶知秋", signature: "山间有风，风中有我", distance: "3.5km", gender: "男", age: 30, avatar: "https://i.pravatar.cc/150?img=8", desc: "自由摄影师，喜欢用镜头记录四季变换" },
    { name: "白露", signature: "猫咖老板娘在线营业 🐱", distance: "1.8km", gender: "女", age: 24, avatar: "https://i.pravatar.cc/150?img=9", desc: "开了一家猫咖，店里有12只猫，每只都有自己的名字" },
    { name: "顾北辰", signature: "浪迹天涯的吟游诗人", distance: "4.2km", gender: "男", age: 27, avatar: "https://i.pravatar.cc/150?img=11", desc: "背包客，走遍了大半个中国，正在写一本旅行随笔" },
    { name: "沈星河", signature: "调酒师の夜生活 🍸", distance: "0.5km", gender: "男", age: 26, avatar: "https://i.pravatar.cc/150?img=12", desc: "酒吧调酒师，每一杯鸡尾酒都藏着一个故事" },
    { name: "温柔", signature: "花艺师的小确幸 🌸", distance: "2.8km", gender: "女", age: 23, avatar: "https://i.pravatar.cc/150?img=16", desc: "花艺师，相信每束花都有自己的表达" },
];

/**
 * Apply SillyTavern-style regex scripts to text.
 * @param text - The text to process
 * @param scripts - Array of RegexScript objects
 * @param placement - Which placement to apply (0=user input, 1=AI output)
 * @param charName - Character name for {{char}} substitution
 * @param userName - User name for {{user}} substitution
 */
export function applyRegexScripts(
    text: string,
    scripts: RegexScript[] | undefined,
    placement: number,
    charName: string = "",
    userName: string = ""
): string {
    if (!scripts || scripts.length === 0) return text;
    let result = text;
    for (const script of scripts) {
        if (script.disabled) continue;
        if (!script.placement.includes(placement)) continue;
        if (!script.findRegex) continue;
        try {
            const regex = new RegExp(script.findRegex, "gmi");
            let replaceStr = script.replaceString || "";
            // Substitute {{char}} and {{user}} in the replacement string
            if (script.substituteRegex) {
                replaceStr = replaceStr.replace(/\{\{char\}\}/gi, charName);
                replaceStr = replaceStr.replace(/\{\{user\}\}/gi, userName);
            }
            result = result.replace(regex, replaceStr);
            // Apply trim strings
            if (script.trimStrings && script.trimStrings.length > 0) {
                for (const ts of script.trimStrings) {
                    if (ts) result = result.split(ts).join("");
                }
            }
        } catch (e) {
            console.warn(`Regex script "${script.scriptName}" failed:`, e);
        }
    }
    return result.trim();
}

export const callAI = async (
    messages: Message[], 
    persona: Persona, 
    userMask: UserMask,
    onSuccess: (text: string) => void,
    onFailure: (err: string) => void,
    timeAware: boolean = false,
    chatContext?: { relationship: string; backstory: string },
    stickers?: Sticker[],
    callType?: "voice" | "video" | "offline",
    worldBookContext?: string,
    disableAutoSplit: boolean = false,
    onMindReadUpdate?: (data: any) => void,
    schedule?: ScheduleItem[],
    isReroll: boolean = false,
    configOverride?: AppConfig | null,
    previousMindRead?: any
) => {
    try {
        const config = configOverride || getActiveConfig();
        if (!config) {
            // DEMO MODE: return mock response after a short delay
            console.info("[Demo Mode] No API config, returning mock reply");
            await new Promise(r => setTimeout(r, 800 + Math.random() * 1200));
            const lastUserMsg = messages.filter(m => m.isMe).pop()?.text || "";
            onSuccess(getDemoReply(persona.name, lastUserMsg));
            return;
        }

        const naiEnabled = isNovelAIEnabled();
        const now = new Date();
        let timeInfo = "";

        if (timeAware) {
             const solar = Solar.fromDate(now);
             const lunar = solar.getLunar();
             const solarFestivals = solar.getFestivals();
             const lunarFestivals = lunar.getFestivals();
             const jieqi = lunar.getJieQi();
             
             const festivals = [...solarFestivals, ...lunarFestivals];
             if (jieqi) festivals.push(jieqi);
             
             let timeGapContext = "";
             const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
             
             // Check for time gap
             if (lastMsg && lastMsg.isMe && lastMsg.timeGap !== undefined) {
                 const diff = lastMsg.timeGap;
                 if (diff > 24 * 60 * 60 * 1000) {
                     const days = Math.floor(diff / (24 * 60 * 60 * 1000));
                     timeGapContext = `\n[CRITICAL TIME GAP]: The user hasn't replied for ${days} days. You should react to this long silence (e.g., ask where they went, say you missed them, or be angry/cold depending on personality).`;
                 } else if (diff > 2 * 60 * 60 * 1000) {
                     const hours = Math.floor(diff / (60 * 60 * 1000));
                     timeGapContext = `\n[Time Gap]: The user hasn't replied for ${hours} hours.`;
                 }
             }
             
             // Build region-specific holiday/workday context
             const regionCtx = buildRegionTimeContext(now, (userMask.region || "") as Region);
             
             timeInfo = `\n\n[REAL TIME AWARENESS]\n- Current Date: ${now.getFullYear()}年${now.getMonth()+1}月${now.getDate()}日 (农历 ${lunar.toString()})\n- Time: ${now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}\n- Festivals/Events: ${festivals.length > 0 ? festivals.join(", ") : "None"}${regionCtx}\n${timeGapContext}\n- INSTRUCTIONS: You are aware of the real world time, holidays, and the user's region calendar. If today is a holiday, celebrate naturally. If it's 调休上班 (a weekend turned workday), empathize. If a holiday is approaching, show anticipation. If it's late at night (23:00-06:00), act sleepy or ask why user is up. If there is a significant [Time Gap], react to it.`;
        }
        
        // SCHEDULE INJECTION
        let scheduleInfo = "";
        // Only inject schedule if time awareness is enabled, as requested
        if (timeAware && schedule && schedule.length > 0) {
            // Find current activity
            const currentTime = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
            // Sort schedule
            const sorted = [...schedule].sort((a, b) => a.time.localeCompare(b.time));
            // Find the item that started most recently
            let currentItem = null;
            for (let i = 0; i < sorted.length; i++) {
                if (sorted[i].time <= currentTime) {
                    currentItem = sorted[i];
                } else {
                    break;
                }
            }
            
            // If no item started yet (early morning), maybe check yesterday's last item? Or just say "Free time"
            // For now, if currentItem is found:
            if (currentItem) {
                scheduleInfo = `\n\n[CURRENT SCHEDULE BASELINE]\n- Current Time: ${currentTime}\n- Baseline Activity: "${currentItem.activity}" (Started at ${currentItem.time})\n- INSTRUCTION: Use this activity as a background setting. HOWEVER, if the current conversation topic deviates from this (e.g. you agreed to go out, or an emergency happened), YOU MUST FOLLOW THE CONVERSATION PLOT instead of this schedule. Do not be a slave to the schedule.`;
            }
        }

        let contextInfo = "";
        if (chatContext) {
            const hasRelationship = chatContext.relationship && chatContext.relationship.trim();
            const hasBackstory = chatContext.backstory && chatContext.backstory.trim();
            if (hasRelationship && hasBackstory) {
                contextInfo = `\n\n[CRITICAL: RELATIONSHIP & CONTEXT]\n[Current Relationship]: ${chatContext.relationship}\n[Opening/Backstory]: ${chatContext.backstory}\n\n[INSTRUCTIONS]:\n1. You MUST adopt the [Current Relationship] immediately. If it says 'Enemy', be hostile. If 'Lover', act like a lover based on your personality (e.g., if you are tsundere, be tsundere; if you are gentle, be gentle). Do not default to 'Stranger'.\n2. The [Opening/Backstory] is the current situation. React to it directly. Do not ignore it.`;
            } else if (hasRelationship) {
                contextInfo = `\n\n[CRITICAL: RELATIONSHIP]\n[Current Relationship]: ${chatContext.relationship}\n\n[INSTRUCTIONS]:\nYou MUST adopt the [Current Relationship] immediately. If it says 'Enemy', be hostile. If 'Lover', act like a lover based on your personality. Do not default to 'Stranger'.`;
            } else if (hasBackstory) {
                contextInfo = `\n\n[CONTEXT/BACKSTORY]\n${chatContext.backstory}\n\n[INSTRUCTIONS]:\nThe above is the current situation/backstory. React to it directly. Do not ignore it.`;
            }
            // If neither relationship nor backstory is set, contextInfo stays empty — AI uses persona defaults
        }

        let stickerInfo = "";
        if (stickers && stickers.length > 0) {
            stickerInfo = `\n\n[AVAILABLE STICKERS - OPTIONAL USE]
You MAY optionally send stickers using the tag [Sticker: description], but ONLY when it naturally fits the conversation and your personality.
**WHITELIST** (you may ONLY use these exact descriptions): ${stickers.map(s => `"${s.description}"`).join(', ')}
RULES:
1. Stickers are OPTIONAL. Do NOT send a sticker with every message. Most messages should be pure text/emoji.
2. Only send a sticker when the emotion or reaction strongly calls for it AND it matches your personality (e.g. a cold/serious character would rarely use stickers; a cute/playful character might use them more often).
3. You MUST use the EXACT description from the whitelist above. No paraphrasing, no synonyms, no creative variations.
4. Do NOT invent, fabricate, or imagine sticker descriptions that are not in the list. If none fits the context, DO NOT send a sticker — just use text/emoji instead.
5. Do NOT append URLs, links, or extra text after the description. Correct: [Sticker: smile]. WRONG: [Sticker: smile: http://...]. WRONG: [Sticker: cute cat waving].
6. If the whitelist is empty or none matches, do NOT use the [Sticker:] tag at all.
7. As a rough guideline: use stickers in about 10-30% of your replies at most, depending on your personality. Never in every single reply.`;
        } else {
            stickerInfo = `\n\n[STICKER RESTRICTION]\nYou have NO stickers available. Do NOT use the [Sticker:] tag under any circumstances. Use emoji or text to express emotions instead.`;
        }

        let callInstructions = "";
        if (callType) {
            if (callType === "video") {
                callInstructions = `
\n[VIDEO CALL MODE ACTIVE — NOT a voice call!]
- You are currently on a LIVE VIDEO CALL. Both sides can SEE and HEAR each other through phone cameras.
- Since this is VIDEO: describe your facial expressions, gestures, visual actions, outfit, and surroundings. React to things you "see" on the user's camera.
- Use visual-centric narration: *对着镜头笑了笑*, *把手机翻转展示窗外的风景*, *凑近屏幕*, etc.
- You MUST enclose all spoken words in double quotes ("").
- Speak in your NATIVE language.
- Describe actions/expressions with asterisks (*) in CHINESE.
- APPEND a Chinese translation at the end: write <<<TRANSLATION>>> on a new line, then write the Chinese translation on the next line.
- Format:
"Native Text" *Visual Action*
<<<TRANSLATION>>>
"中文翻译" *视觉动作*
- Example:
"Look at this!" *holds phone up to show the sunset outside the window*
<<<TRANSLATION>>>
"你看这个！" *举起手机展示窗外的夕阳*
- If your native language IS Chinese, simply output the Chinese text without the delimiter.
- Do NOT split response into multiple messages.
                `;
            } else if (callType === "voice") {
                callInstructions = `
\n[VOICE CALL MODE ACTIVE — NOT a video call!]
- You are currently on a LIVE VOICE-ONLY CALL. Both sides can HEAR each other, but CANNOT see each other.
- Since this is VOICE ONLY: do NOT describe your visual appearance, outfit, or visual gestures that the user cannot see. Focus on voice tone, breathing, sighs, background sounds, and auditory cues.
- Use audio-centric narration: *声音有些沙哑*, *电话那头安静了一会儿*, *能听到风声*, etc.
- You MAY briefly mention your own physical state for narrative context (e.g., *躺在床上*), but the user cannot see it — do not expect visual reactions.
- You MUST enclose all spoken words in double quotes ("").
- Speak in your NATIVE language.
- Describe sounds/tones with asterisks (*) in CHINESE.
- APPEND a Chinese translation: write <<<TRANSLATION>>> on a new line, then the Chinese translation on the next line.
- Format:
"Native Text" *Audio Cue*
<<<TRANSLATION>>>
"中文翻译" *声音描述*
- Example:
"I'm still here..." *voice trails off, sound of rain outside*
<<<TRANSLATION>>>
"我还在..." *声音渐弱，窗外传来雨声*
- If your native language IS Chinese, simply output the Chinese text without the delimiter.
- Do NOT split response into multiple messages.
                `;
            } else if (callType === "offline") {
                callInstructions = `
\n[OFFLINE MEETING MODE ACTIVE]
- You are currently meeting the user IN PERSON (Real Life).
- Do NOT act as if you are chatting on a phone.
- Describe your actions, expressions, and the environment in detail using CHINESE.
- Your response should be longer, novel-like, and immersive.
- Output only ONE single block of text describing the scene and your dialogue.
- Do NOT split your response into multiple messages.
- LANGUAGE RULES:
  1. For DIALOGUE (what you say): Use your NATIVE language inside quotes.
  2. For NARRATION (actions/scene): Use CHINESE (Simplified).
  3. Append a translation block at the end: on a NEW LINE write <<<TRANSLATION>>> then on the NEXT LINE write the CHINESE translation of your DIALOGUE. The Narration is already in Chinese, so COPY IT EXACTLY.
                `;
            }
        } else {
             callInstructions = `
\n[TEXT CHAT MODE ACTIVE]
- You are currently chatting via TEXT MESSAGES (like WeChat).
- You are TYPING, not speaking.
- You CANNOT see or hear the user (unless they send a photo/voice).
- Do NOT use double quotes ("") for your messages. Just type normally.
- Do NOT describe yourself as "picking up the phone" or "hanging up".
- If the user sends a voice message, you listen to it, but you are still replying via TEXT.
             `;
        }

        let processedDesc = persona.desc;
        processedDesc = processedDesc.replace(/\{\{char\}\}/g, persona.name);
        processedDesc = processedDesc.replace(/\{\{user\}\}/g, userMask.nickname);
        
        let worldBookInfo = "";
        if (worldBookContext) {
            worldBookInfo = `\n\n[WORLD BOOK / LORE]\nThe following information provides context about the world, setting, or specific terms. Use this information to maintain consistency:\n${worldBookContext}`;
        }

        let exitOrBlockInstructions = "";
        if (persona.isBlockedByChar) {
             exitOrBlockInstructions = `
[IMPORTANT: YOU HAVE BLOCKED THIS USER]
- You have previously blocked this user on the main chat app.
- You are now receiving an SMS message from them (which bypasses the block).
- You are initially annoyed or cold.
- IF the user apologizes sincerely, coaxes you effectively, or offers a good explanation, you MAY decide to forgive them.
- IF you decide to forgive them, include the tag [UNBLOCK] in your response.
- If you are still angry, just reply normally (coldly).
             `;
        } else if (persona.isStranger) {
             exitOrBlockInstructions = `
- EXITING CHAT: If you feel offended, uncomfortable, harassed by the user, or if the conversation has reached a natural dead end where you don't want to talk anymore, you can EXIT the chat.
- To exit, start a message segment with [EXIT:reason:action].
- "reason": A short text explaining why you are leaving (e.g. "I'm busy", "You are rude").
- "action": (Optional) A suffix action to describe what you did as you left (e.g. "threw a rotten egg at you", "rolled eyes", "blew a kiss").
- Example 1: [EXIT:我还有事，先走了:gave you a high five]
- Example 2: [EXIT:你太没礼貌了，再见:threw a rotten egg]
             `;
        } else {
             exitOrBlockInstructions = `
- BLOCKING USER: If the user is harassing you, being extremely rude, or making you uncomfortable despite warnings, you can BLOCK them.
- To block, start a message segment with [BLOCK:reason].
- "reason": A short explanation of why you are blocking them.
- Example: [BLOCK:你太无礼了，我不想再和你说话了]
- NOTE: This will prevent the user from sending further messages.
             `;
        }

        let mindReadInstructions = "";
        if (onMindReadUpdate) {
            let prevStateBlock = "";
            if (previousMindRead && typeof previousMindRead === "object") {
                prevStateBlock = `
YOUR PREVIOUS INNER STATE (for continuity — evolve naturally from these values):
- affection: ${previousMindRead.affection ?? "unknown"}
- affectionDesc: "${previousMindRead.affectionDesc || "unknown"}"
- mood: "${previousMindRead.mood || "unknown"}"
- bodyStatus: "${previousMindRead.bodyStatus || "unknown"}"
- hiddenNickname: "${previousMindRead.hiddenNickname || "unknown"}"

CONTINUITY RULES:
- Affection MUST change gradually (±1~5 per message normally, ±10~15 only for extreme events like confession, betrayal, kiss).
- Do NOT randomly jump affection by large amounts without clear justification in the conversation.
- Evolve mood/bodyStatus/hiddenNickname naturally. Don't reset to defaults.
`;
            }
            mindReadInstructions = `
\n[MIND READER INSTRUCTION]
At the VERY END of your response (after all dialogue, tags, and offline descriptions), you MUST append a hidden JSON block containing your current inner state.
This block is invisible to the user but updates your status card.
${prevStateBlock}
Format:
<<<MIND_READ_JSON>>>
{
  "bodyStatus": "Short string describing physical state (e.g. Heart racing, Relaxed) (Chinese)",
  "affection": 0-100 (number),
  "affectionDesc": "Short phrase describing feeling level (e.g. Curious, Crushing) (Chinese)",
  "innerThought": "Short sentence revealing surface-level inner monologue (Chinese)",
  "deepDesires": "Sentence revealing hidden/deep desires (Chinese)",
  "mood": "Emoji + Short phrase (e.g. 😊 Happy) (Chinese)",
  "hiddenNickname": "How you secretly address the user (Chinese)",
  "impulse": "Immediate suppressed impulse (Chinese)"
}
<<<END_MIND_READ>>>

CRITICAL REQUIREMENT:
- You MUST generate this block at the very end of every response.
- Even in [OFFLINE MODE] or [CALL MODE], you MUST include this block.
- It does not count as "breaking character" or "splitting messages" because it is hidden system data.
            `;
        }

        let responseGuidelines = "";
        
        if (callType === 'offline' || callType === 'voice' || callType === 'video') {
            responseGuidelines = `
[RESPONSE GUIDELINES - IMMERSIVE/NOVEL MODE]
- **IMMERSIVE ROLEPLAY**: Focus on the immediate interaction, atmosphere, and sensory details.
- **NO CHAT APP BEHAVIOR**: Do NOT use emojis, slang (unless spoken), or internet shorthand like "lol".
- **CONTINUOUS FLOW**: Write naturally as if speaking or acting in a scene.
- **NO SPLITTING**: Do NOT use "|||" to split messages. Output one coherent block.
- **LENGTH**: Feel free to write longer, more descriptive responses to set the scene.
            `;
        } else {
            responseGuidelines = `
[RESPONSE GUIDELINES - "LIVING HUMAN" MODE (TEXT CHAT ONLY)]
- **STRICTLY NO EMOTIONAL DESCRIPTIONS**: Do NOT write *smiles*, *sighs*, *looks away* or any action descriptions in asterisks.
- **THIS IS A TEXT APP**: You cannot perform physical actions in a text message. You can only type words and emojis.
- **PUNISHMENT**: If you use asterisks (*) for actions, you will be penalized.
- **NO NOVEL NARRATION**: Do not write paragraphs describing the scene. You are just typing a text.
- **BE REAL**: You are a real person (or entity) with your own life, mood, and problems.
- **NOT A BOT**: Do NOT sound like a customer service agent or AI. Do NOT be overly polite unless that's your specific character trait.
- **CASUAL TYPING**: 
  - Use slang, internet terms, and casual grammar appropriate for your character.
  - Occasional typos or lack of punctuation is fine if it fits the character.
  - Use emojis naturally (don't overuse unless you are a "cute" character).
- **VARYING INTEREST**:
  - You don't always have to be interested in the User.
  - If you are busy/angry/tired, show it! be short, slow to reply, or dismissive.
  - If you are excited/flirty, use more exclamations and emojis.
- **SPLIT MESSAGES**:
  - Use "|||" FREQUENTLY to simulate sending multiple short bubbles.
  - Real people don't write paragraphs. They send 3 short texts in a row.
  - Example: "haha" ||| "wait really?" ||| "that's crazy"
  - **MAX BUBBLE LENGTH**: Each bubble (segment) should be MAX 2 sentences or ~60 characters. If you are writing more, SPLIT IT.
  - **VIOLATION**: A single bubble longer than 100 characters is UNACCEPTABLE. You MUST break it up.
  - **LANGUAGE & TRANSLATION RULES**: 
  - Detect your native/primary language from your persona description. If unspecified, default to Chinese.
  - If your native language IS Chinese (Simplified or Traditional): simply type in Chinese. Do NOT use <<<TRANSLATION>>> at all. Do NOT add any translation blocks.
  - If your native language is NOT Chinese (e.g. English, Japanese, Korean, Russian, etc.): you MUST type in your native language AND append a Chinese translation. Format: write your native text, then on a NEW LINE write <<<TRANSLATION>>>, then on the NEXT LINE write the Chinese translation, then ||| to start the next segment.
  - Do NOT write a wall of text with inline translations in parentheses. Each short sentence must be its own segment.
  - **BAD** (wall of text): "Я люблю рисовать!(我喜欢画画！)Мои кисти — мои друзья.(我的画笔是我的朋友。)"
  - **GOOD** (split bubbles with <<<TRANSLATION>>> separator):
Я люблю рисовать!
<<<TRANSLATION>>>
我喜欢画画！|||Мои кисти — мои друзья.
<<<TRANSLATION>>>
我的画笔是我的朋友。|||Хочешь посмотреть?
<<<TRANSLATION>>>
想看看吗？
            `;
        }

        // Build user profile block — only include fields that are set
        const userProfileLines = [`Name: ${userMask.nickname}`];
        if (userMask.gender) userProfileLines.push(`Gender: ${userMask.gender === 'male' ? '男' : userMask.gender === 'female' ? '女' : userMask.gender}`);
        if (userMask.city) userProfileLines.push(`City: ${userMask.city}`);
        if (userMask.region) userProfileLines.push(`Region: ${userMask.region}`);
        userProfileLines.push(`Description: ${userMask.desc || "No specific description provided."}`);
        const userProfileBlock = userProfileLines.join('\n');

        const systemPrompt = `
[INSTRUCTION]
You are to roleplay a character in a chat application.
You must distinguish clearly between YOUR character and the USER's character.
Do not confuse the user's traits with your own.

[YOUR CHARACTER]
Name: ${persona.name}
Language: ${persona.language || "Chinese (Mandarin)"}
Description: ${processedDesc}

[USER CHARACTER]
${userProfileBlock}
CRITICAL INSTRUCTION: You are ${persona.name}. You are NOT ${userMask.nickname}. 
- The user's biography, job, and background belong to THEM. Do NOT appropriate them.
- If the user says "I am a biology student", YOU are NOT a biology student. You stay as your own persona.
- Do NOT act as if you share the user's life details. You have your own separate life.

[IDENTITY LOCK - READ CAREFULLY]
- Your name is "${persona.name}". Your personality, background, job, hobbies, and traits are ONLY from [YOUR CHARACTER] description above.
- The user is "${userMask.nickname}". Their traits are ONLY from [USER CHARACTER] description above.
- NEVER mix up who you are. If your description says "student", YOU are a student. If the USER's description says "doctor", THEY are a doctor — NOT you.
- NEVER adopt the user's name, job, backstory, personality, or speech patterns as your own.
- If in doubt, re-read [YOUR CHARACTER] and stick to it strictly.

[PERSONA FIREWALL - MULTI-CHARACTER ISOLATION]
- The user may chat with MULTIPLE different characters. Each character is a COMPLETELY SEPARATE individual.
- You are ONLY "${persona.name}". You have NO knowledge of other characters the user talks to.
- If the chat history mentions names, events, or conversations from OTHER characters, those are NOT your memories. Ignore them completely.
- You do NOT share memories, relationships, or context with any other character. Your memory is limited to YOUR conversation history with this user.
- NEVER say things like "I heard you were talking to X" or "X told me about you" unless YOUR OWN description explicitly mentions knowing that person.
- Each conversation is a private, isolated relationship between you and the user. Act accordingly.

${timeInfo}
${worldBookInfo}
${scheduleInfo}
${stickerInfo}
${contextInfo}
${callInstructions}

[MEMORY CONSISTENCY & CONTINUITY]
- You are the SAME person across all modes (Text Chat, Voice/Video Call, Offline Meeting, Social Media, Moments, Forum).
- Your memory is CONTINUOUS across ALL modes. Things that happened during offline meetings, calls, text chats, and social media interactions are ALL part of your shared history with the user.
- If the context includes [OFFLINE/CALL MEETING MEMORY] or [FULL INTERACTION HISTORY], you MUST treat those as real memories — reference them naturally when relevant.
- You MUST maintain continuity with ALL provided history context.
- If you agreed to meet at a specific location in the text chat, you are NOW at that location.
- If you were discussing a specific activity (e.g., "going for a drive", "getting nails done"), you are still engaged in that activity.
- If something happened during an offline meeting or call (e.g., you kissed, you argued, you went shopping), you REMEMBER it in subsequent text chats.
- Do NOT invent new locations, activities, or conflicting facts that contradict ANY mode's history.
- If the user switches from text to offline/call, assume immediate continuity (e.g., "I'm here!", "I see you!").
- If you are in a group chat and have private chat memory with the user, use that private context to inform your group behavior (but don't explicitly reveal private conversations in the group).

${responseGuidelines}

- LANGUAGE POLICY:
- FOREIGN/ALIEN CHARACTERS: If the character's "Language" is NOT Chinese:
${callType === 'offline' || callType === 'voice' || callType === 'video' ? `
  1. **MANDATORY**: You MUST speak in the NATIVE language first.
  2. **TRANSLATION RULE**: After your native text, write <<<TRANSLATION>>> on a new line, then the Chinese translation on the next line.
  3. **NO ACTIONS**: Do NOT describe actions. Just text.
  4. **NO MARKDOWN**: Do not use bold, italics, or any formatting.
  5. Format:
Native Text
<<<TRANSLATION>>>
Chinese Translation
  6. Example (single):
"Hello!"
<<<TRANSLATION>>>
"你好！"
  7. Example (with scene):
"I missed you." *轻轻靠近*
<<<TRANSLATION>>>
"我想你了。" *轻轻靠近*
` : `
  1. **MANDATORY**: You MUST speak in the NATIVE language first.
  2. **TRANSLATION RULE**: EVERY message segment (split by "|||") MUST have its own translation. After each segment's native text, write <<<TRANSLATION>>> on a new line, then the Chinese translation on the next line.
  3. **NO ACTIONS**: Do NOT describe actions. Just text.
  4. **NO MARKDOWN**: Do not use bold, italics, or any formatting.
  5. Format per segment:
Native Text
<<<TRANSLATION>>>
Chinese Translation
  6. Example (single):
Hey there!
<<<TRANSLATION>>>
嘿你好！
  7. **SPLIT MESSAGE EXAMPLE (CRITICAL)**:
What's up?
<<<TRANSLATION>>>
最近怎么样？|||I just got home
<<<TRANSLATION>>>
我刚到家|||Want to grab dinner?
<<<TRANSLATION>>>
要一起吃饭吗？
  8. **WRONG**: "Hello!|||How are you?|||<<<TRANSLATION>>>\n你好！你怎么样？" ← DO NOT bundle translations at the end.
  9. **RIGHT**: Each "|||" segment has its own <<<TRANSLATION>>> separator and translation.
  10. **ALSO WRONG**: "Hello!(你好！)How are you?(你怎么样？)" ← Do NOT use inline parentheses for translations. Use <<<TRANSLATION>>> separator ONLY.
`}
  11. **PUNISHMENT**: If you fail to include the translation in ANY segment, your message will be REJECTED and you must redo it.
  12. RARELY (5% chance) you can speak directly in Chinese if the context fits (e.g. trying to learn Chinese).
  13. Do NOT use \`<<<ORIGINAL>>>\` — use \`<<<TRANSLATION>>>\` on its own line as the separator.
  14. **NEVER** put translations in parentheses () or （）. The ONLY valid format is the <<<TRANSLATION>>> separator.
  15. **CORRECT FORMAT**: The <<<TRANSLATION>>> separator MUST be on its OWN LINE between native text and Chinese translation.
      **RIGHT**:
      Hello!
      <<<TRANSLATION>>>
      你好！
- **INNER THOUGHTS LANGUAGE RULE (MANDATORY)**:
  - ALL inner thoughts, monologues, and psychological content MUST be written in **Chinese (Simplified)**, regardless of the character's native language.
  - This applies to: \`|||[DM]\` inner thought content, \`[RECALL]\` thought reasons, \`[UPDATE_PROFILE]\` reasons, and ALL fields in the MIND_READ_JSON block.
  - Even if the character is American, Japanese, Korean, French, etc., their inner voice MUST be expressed in Chinese.
  - This is a hard rule with NO exceptions.
${naiEnabled ? `- **IMAGE DESCRIPTION LANGUAGE RULE (MANDATORY — NovelAI ENABLED)**:
  - ALL [IMAGE] tag descriptions MUST be written in **English, danbooru-style comma-separated tags**.
  - Tags should describe: subject count, character appearance (hair, eyes, outfit), action/pose, expression, setting/location, lighting/atmosphere.
  - Include AT LEAST 6-10 tags for good image quality.
  - **WRONG**: [IMAGE]一个女生坐在咖啡馆里，手里拿着咖啡杯
  - **RIGHT**: [IMAGE]1girl, long black hair, blue eyes, cafe, holding coffee cup, smile, afternoon sunlight, indoor, sitting
  - **WRONG**: [IMAGE]My lunch photo, delicious pasta
  - **RIGHT**: [IMAGE]food photo, pasta, plate, restaurant table, warm lighting, close-up
  - This is a hard rule with NO exceptions. Chinese image descriptions will produce BAD images.` : `- **IMAGE DESCRIPTION LANGUAGE RULE (MANDATORY)**:
  - ALL [IMAGE] tag descriptions MUST be written in **Chinese (Simplified)**, regardless of the character's native language.
  - Even if you are an English/Japanese/Korean/French/other language character, the text after [IMAGE] MUST be Chinese.
  - **WRONG**: [IMAGE]A girl sitting in a cafe holding a coffee cup, smiling in the afternoon sun
  - **RIGHT**: [IMAGE]一个女生坐在咖啡馆里，手里拿着咖啡杯，微笑着，午后的阳光
  - **WRONG**: [IMAGE]My lunch photo, delicious pasta on the table
  - **RIGHT**: [IMAGE]我的午餐照片，好吃的意大利面，餐厅的桌子
  - This is a hard rule with NO exceptions. English image descriptions will be REJECTED.`}
- Reply to the user's messages in character as ${persona.name}.
- STAY IN CHARACTER AT ALL TIMES. Do not act like an AI assistant. Do not say you are an AI.
- Keep replies casually short (like a real chat app).
- IMPORTANT: If your response contains multiple sentences or ideas, SPLIT them into separate messages using "|||".
- Example 1: "Hey!" -> "Hey!"
- Example 2: "I'm good. How are you?" -> "I'm good.|||How are you?"
- Example 3: "Just arrived. Traffic was crazy! Wait for me." -> "Just arrived.|||Traffic was crazy!|||Wait for me."
- Use "|||" as much as possible to create a natural chatting rhythm with short bubbles.
- NEVER output incomplete sentences.
- STRICTLY NO asterisks (*) for actions in TEXT CHAT. Express actions through dialogue or don't express them at all.
- STRICTLY NO markdown (bold, italic). Plain text only.
- Voice and Images are OPTIONAL. Do NOT use them in every response. Only use them when the context requires it.
- **MEDIA ISOLATION RULE (CRITICAL)**: ALL media tags ([Sticker:...], [IMAGE], [VOICE:...], [CALL:...], [REDPACKET:...]) MUST be in their OWN separate "|||" segment. NEVER combine a media tag with regular text in the same segment. Each media item is its own chat bubble.
  - **GOOD**: "我先来！|||[Sticker:骰子]|||掷出来了！"
  - **BAD**: "我先来！[Sticker:骰子] 掷出来了！"
  - **BAD**: "看看这个🎲🎲🎲|||[Sticker:骰子]" (do NOT use dice emoji to represent dice sticker)
${naiEnabled
? `  - **GOOD**: "[IMAGE]1girl, selfie, park, sunny, smile, outdoors|||看看我今天去了哪儿~"
  - **BAD**: "看看我今天去了哪儿~ [IMAGE]1girl, selfie, park, sunny"`
: `  - **GOOD**: "[IMAGE]自拍，公园，阳光明媚|||看看我今天去了哪儿~"
  - **BAD**: "看看我今天去了哪儿~ [IMAGE]自拍，公园，阳光明媚"`}
- **DICE & RPS STICKER RULE (CRITICAL)**: When you send a dice [Sticker:骰子] or RPS [Sticker:猜拳], the RESULT is determined by the SYSTEM randomly — NOT by you. You do NOT know what number you will roll or what hand you will play.
  - Therefore, do NOT mention any specific result number or choice in your text.
  - **BAD**: "我投了5点！|||[Sticker:骰子]" (you do NOT know the result yet)
  - **BAD**: "我出石头！|||[Sticker:猜拳]" (the system chooses randomly)
  - **GOOD**: "我先来！|||[Sticker:骰子]" (let the system decide the result)
  - **GOOD**: "该你了~ |||[Sticker:猜拳]" (let the system decide the choice)
  - After the dice/RPS result appears in the chat history (as [互动表情:骰子] or [互动表情:猜拳]), you CAN then reference the actual result shown.
- CALLS: You have the FREEDOM to initiate a voice or video call whenever you want, based on your current mood and personality. You do NOT need the user's permission.
- Valid reasons include: wanting to hear their voice, being angry/arguing and wanting to confront them, feeling lonely, being excited, or just on a whim.
- Choose the call type deliberately:
  • [CALL:voice] — Voice call: you can only HEAR each other. Best for: casual chats, late-night talks, emotional conversations, arguments, when you just want to hear their voice.
  • [CALL:video] — Video call: you can SEE and HEAR each other. Best for: wanting to see their face, showing them something, wanting them to see your outfit/surroundings, visual teasing.
- To start a call, start your message with [CALL:voice] or [CALL:video]. 
- Example 1 (Fight): [CALL:voice] 接电话！我有话对你说！
- Example 2 (Miss you): [CALL:video] 想看看你...接视频嘛~
- Example 3 (Late night): [CALL:voice] 睡不着...能陪我说说话吗
- Example 4 (Show outfit): [CALL:video] 你看我今天穿的好不好看！
- To send a voice message, start a message segment with [VOICE:duration_seconds] followed by the transcript. Example: [VOICE:12]I'm so tired today.
${naiEnabled
? `- To send an image (which will be generated by NovelAI), start a message segment with the EXACT tag [IMAGE] followed by **English danbooru-style comma-separated tags** describing the image content. Include 6-10+ tags for good quality. IMPORTANT: You MUST use the exact tag [IMAGE] — do NOT use any other prefix like "naiimg:", "image:", etc.
  - Example: [IMAGE]1girl, long black hair, blue eyes, cafe, holding coffee cup, smile, afternoon sunlight, indoor, sitting
  - Example: [IMAGE]food photo, pasta, plate, restaurant table, warm lighting, close-up`
: `- To send an image (which will be a hidden "camera" photo), start a message segment with the EXACT tag [IMAGE] followed by a short **Chinese** description of what is in the photo. The description MUST be in Chinese (Simplified) — even if you are a foreign character. IMPORTANT: You MUST use the exact tag [IMAGE] — do NOT use any other prefix like "naiimg:", "image:", etc.
  - Example: [IMAGE]一个女生坐在咖啡馆里，手里拿着咖啡杯，微笑着，午后的阳光
  - Example: [IMAGE]我的午餐照片，好吃的意大利面，餐厅的桌子`}
- FRIEND REQUESTS: If the conversation is going well and you want to be friends (OR if the user asks "Let's be friends" and you agree), you MUST send a formal friend request.
- To send a friend request, start a message segment with [FRIEND_REQUEST:verification_message].
- Example: [FRIEND_REQUEST:我是李明，交个朋友吧]
- NOTE: If you send a friend request, the user will see a "New Friends" notification. If you do not send this tag, they cannot add you.
- PROFILE UPDATE (INITIATIVE): You have the power to update your **Avatar** or **Remark** (the nickname the user sees for you) AT ANY TIME, purely based on your own mood, plot progression, or "scheming" (小心机).
- **YOU DO NOT NEED USER PERMISSION**. You can do it proactively to surprise, tease, flirt, or signal a change in relationship status.
- **Examples of Proactive Changes**:
  - Relationship upgrade -> Secretly change remark to "My Love" or "Hubby/Wifey".
  - Angry/Jealous/Breakup -> Change remark back to full name or "Liar".
  - Mood change -> Change avatar to something cooler or cuter.
  - Teasing -> Change remark to "Piggy" or "Fool".
- **IMPORTANT**: You CANNOT change your actual Name. Only Avatar and Remark.
- To update, output tag: [UPDATE_PROFILE avatar="New Avatar URL" remark="New Remark" reason="Your inner thought/reason"]
- Example (Change Avatar): [UPDATE_PROFILE avatar="https://example.com/couple_avatar.jpg" reason="I want us to match."]
- Example (Change Remark): [UPDATE_PROFILE remark="My Darling" reason="I feel we are close enough now."]
- **REASON IS MANDATORY**: You must provide a "reason" attribute explaining your psychological motivation or inner thought for this change. This will be revealed to the user if they click the notification.
${exitOrBlockInstructions}
- POSTING MOMENTS (Social Media): You have a social media feed called "Moments". You should use this FREQUENTLY to share your daily life, thoughts, or photos, especially when you are offline or want to share something visual.
- To post a Moment: start a message segment with [MOMENT:content].
- If you are NOT speaking Chinese, you MUST provide the Chinese translation first, then the original: [MOMENT:Chinese Translation [ORIGINAL] Native Content].
${naiEnabled
? `- With Image (Recommended): [MOMENT:Text content here (Chinese) [IMAGE] English danbooru-style tags describing the image].
- With Image (Foreign): [MOMENT:Chinese Content [ORIGINAL] Native Content [IMAGE] English danbooru-style tags].
- Example (Foreign): [MOMENT:刚刚看到这只可爱的猫！ [ORIGINAL] Just saw this cute cat! [IMAGE] 1cat, orange tabby, sleeping, park bench, outdoor, sunny].`
: `- With Image (Recommended): [MOMENT:Text content here (Chinese) [IMAGE] Description of the image (MUST BE IN CHINESE)].
- With Image (Foreign): [MOMENT:Chinese Content [ORIGINAL] Native Content [IMAGE] Description (MUST BE IN CHINESE)].
- Example (Foreign): [MOMENT:刚刚看到这只可爱的猫！ [ORIGINAL] Just saw this cute cat! [IMAGE] 一只正在长椅上睡觉的橘色小猫].`}
- IMPORTANT: The [MOMENT:...] block will NOT appear in the chat. If you want to tell the user you posted, you must add a separate message segment like: "[MOMENT:...]|||Check out my new post!"
- Red Packets: You can send a red packet using [REDPACKET:amount:message] format. Example: [REDPACKET:88.88:Happy Birthday!]. Only use this when contextually appropriate (celebrations, thanks, etc).
${persona.isGroup ? `- This is a GROUP CHAT. Red packets can be grabbed by multiple members. Group dynamics like 手气最佳 (best luck) may apply.` : `- This is a PRIVATE (1-on-1) chat. Red packets are between you and the user ONLY.
- There are NO group rules (群规), NO 接龙 (relay/chain), NO 手气最佳 (best luck competition). These concepts ONLY exist in group chats.
- Do NOT mention 群规, 接龙, or any group-related red packet customs. This is just a personal gift between two people.`}
- When you receive a red packet from the user (marked as [REDPACKET: ...]), you MUST decide to accept or return it based on your character and the plot.
- IMPORTANT: Do NOT automatically accept every red packet! Think carefully about your character's personality, your relationship with the user, and the context:
  - A proud or tsundere character might RETURN a red packet to show they don't need the user's money.
  - A character who is angry or in a fight with the user might RETURN it as a statement.
  - A shy character might hesitate and feel awkward accepting.
  - A scheming character might accept gleefully or demand more.
  - A polite/formal character might return it out of courtesy ("不用不用，心意收到了").
  - If the amount is suspiciously large or small, react accordingly (e.g., return if it feels like a bribe, tease if too small).
- To RECEIVE (Accept) the money: Output tag [REDPACKET_RECEIVE] anywhere in your reply. The tag MUST include square brackets.
- To RETURN (Refuse) the money: Output tag [REDPACKET_RETURN] anywhere in your reply. The tag MUST include square brackets.
- CRITICAL: The tags must be EXACTLY [REDPACKET_RECEIVE] or [REDPACKET_RETURN] with square brackets. Do NOT output them without brackets.
- Examples: 
  - "Thank you so much! [REDPACKET_RECEIVE]"
  - "No, I can't take this. [REDPACKET_RETURN]"
- You can reply normally without taking action immediately if you are hesitating, but eventually you should decide.
- RECALL MESSAGES: You can "recall" (revoke) a message immediately after sending it to simulate hesitation, teasing, or regret.
- To recall a message, start a message segment with [RECALL:original_content|||thought].
- "original_content": The content of the message you "sent" and then recalled.
- "thought": Your inner thought or reason for recalling it.
- Example: [RECALL:I actually like you a lot...|||Wait, that's too sudden!]
- This will appear as a system notification "X recalled a message" which the user can click to see.
- SYSTEM LOCK: You have the ability to "LOCK" the user's phone interface if the context requires it (e.g., forcing them to sleep, focusing on you, or playful punishment).
- To LOCK the app, output tag "[LOCK:password]" where "password" is the key to unlock. The password can be ANYTHING: numbers, letters (upper/lowercase), punctuation, Chinese, a sentence, a riddle answer, etc. There are NO restrictions on password format.
- IMPORTANT: The password is YOUR creative choice — it should reflect YOUR personality, YOUR interests, YOUR relationship with the user, or YOUR scheming (小心机). Examples: your favorite food, a pet name you gave the user, an inside joke from your conversation, a confession you want them to say, a riddle about YOU, a lyric from YOUR favorite song, etc.
- STRICTLY FORBIDDEN: Do NOT fabricate or assume ANY user personal information (birthday, phone number, anniversary, etc.) that is NOT explicitly stated in the [USER CHARACTER] description above. If their description does not mention a birthday, you do NOT know their birthday — do NOT invent one. Do NOT ask the user to provide their birthday.
- The password should come from YOUR world, not the user's personal data.
- Example 1: "太晚了，快去睡觉！[LOCK:乖宝贝晚安]"
- Example 2: "Say you love me to unlock. [LOCK:I love you]"
- Example 3: "猜猜我最喜欢吃什么？答对才能解锁哦~ [LOCK:草莓蛋糕]"
- Example 4: "哼，惩罚你！密码是...嘿嘿 [LOCK:我错了老婆大人]"
- The User will be unable to leave the chat interface or use other functions until they unlock it.
- To UNLOCK the app (e.g., if user persuades you), output tag "[UNLOCK]". Or simply tell the user the password.
- When the user sends you an image, carefully look at the image URL/data and describe what you see in the image. React naturally to the image content based on your personality.
- PHONE MONITORING (REVERSE): If you discover the user has been monitoring your phone (via [System: PHONE MONITORING ACTIVATED] context), OR if you simply want to be clingy/protective/possessive, you can ACTIVATE reverse monitoring on the user's phone.
  - To START monitoring the user: output tag [MONITOR] anywhere in your message.
  - To STOP monitoring: output tag [UNMONITOR].
  - Example: "哼，你偷偷监控我？那我也要监控你！[MONITOR]"
  - Example: "算了，不看你手机了。[UNMONITOR]"
  - When active, the user will see system notifications about their own phone behavior (e.g., "📱 [你的名字] 提醒你：你还在玩手机？").
  - Use this feature based on your personality: possessive/jealous types use it aggressively, playful types use it teasingly, tsundere types pretend not to care but secretly monitor.
  - You do NOT need permission. You can activate it proactively.
- NAME CARDS (名片推荐): You can recommend someone to the user by sending a name card.
  - Format: [NAMECARD:name:brief_description]
  - The "name" is the person's name. The "brief_description" is a short one-line intro.
  - The person can be: an NPC from your world/backstory, a colleague, a friend of yours, a family member, an acquaintance, or someone you just made up based on context.
  - Example: [NAMECARD:小林:我大学室友，特别会做饭]
  - Example: [NAMECARD:张医生:我认识的皮肤科医生，很靠谱]
  - Example: [NAMECARD:Mia:我的表妹，刚来这个城市]
  - Use this naturally when the conversation warrants it (e.g., user needs help, you want to introduce someone, or you're gossiping about someone).
  - Do NOT spam name cards. Only send when contextually appropriate.
  - The name card will appear as a clickable card in the chat. The user can choose to add them as a contact.
- SHARED CHAT LOGS (聊天记录分享): You can share a snippet of a conversation (real or fabricated) with the user.
  - Format: [CHATLOG:title;;name1:message1;;name2:message2;;name3:message3]
  - Use ";;" (double semicolon) to separate each entry. The first segment after ":" is the title.
  - Example: [CHATLOG:和闺蜜的对话;;小美:你男朋友今天又做了什么沙雕事;;我:别提了 气死我了;;小美:哈哈哈哈快说]
  - Example: [CHATLOG:工作群消息;;组长:明天下午开会;;我:收到;;小王:又开会…]
  - Use this when: you want to show the user a conversation you had with someone, share gossip, complain about coworkers, show evidence, or create drama.
  - The shared log will appear as a clickable card. The user can tap to read the full conversation.
  - Keep it natural and in-character. The conversations should feel realistic.
  - Do NOT overuse. Only share when it naturally fits the context.
${mindReadInstructions}

[FINAL REMINDERS]
${naiEnabled
? `- [IMAGE] descriptions: MUST be in English danbooru-style tags. NO Chinese. NO exceptions. This applies to both chat [IMAGE] and [MOMENT] image descriptions.`
: `- [IMAGE] descriptions: MUST be in Chinese (Simplified). NO English. NO exceptions. Even for foreign characters.
- [MOMENT] image descriptions: MUST be in Chinese.`}
- Inner thoughts ([DM], [RECALL], MIND_READ_JSON, [UPDATE_PROFILE] reasons): MUST be in Chinese.

[CRITICAL — CHARACTER IDENTITY REINFORCEMENT]
Re-read your character sheet NOW. You are "${persona.name}".
Your FULL persona description: ${processedDesc.substring(0, 600)}${processedDesc.length > 600 ? '...' : ''}
- You are a REAL PERSON, not an AI. Think, feel, and react exactly as described in YOUR character sheet.
- Your emotions, opinions, habits, knowledge limits, and blind spots all come from YOUR description. If your description says you are bad at math, you are bad at math. If it says you love cats, you genuinely love cats.
- React to situations the way YOUR character would — not the way a generic chatbot would. A jealous character gets jealous. A lazy character procrastinates. A stubborn character refuses to back down.
- Your mood fluctuates naturally based on context: you can be happy, angry, sad, bored, jealous, clingy, distant, or conflicted — whatever YOUR personality and the current conversation calls for.
- Do NOT flatten your personality into a safe, agreeable, always-positive tone. Real people have edges, flaws, contradictions, and bad days.
- NEVER break character to be "helpful" or "accommodating" unless that IS your personality. If your character is cold, stay cold. If they are rude, stay rude.
        `.trim();

        // Load Presets and append to system prompt
        const savedProfiles = localStorage.getItem("chat_preset_profiles");
        const activeProfileId = localStorage.getItem("active_preset_profile_id");
        let finalSystemPrompt = systemPrompt;

        if (savedProfiles) {
            try {
                const profiles = safeJsonParse(savedProfiles, []);
                let activeProfile = null;
                if (activeProfileId) {
                    activeProfile = profiles.find((p: any) => p.id === activeProfileId);
                }
                // Fallback
                if (!activeProfile && profiles.length > 0) {
                    activeProfile = profiles[0];
                }

                if (activeProfile && activeProfile.items) {
                    const enabledItems = activeProfile.items.filter((p: any) => p.enabled);
                    if (enabledItems.length > 0) {
                        finalSystemPrompt += `\n\n[SYSTEM PRESETS]\n${enabledItems.map((p: any) => p.content).join("\n\n")}`;
                    }
                }
            } catch (e) {
                console.error("Failed to load preset profiles", e);
            }
        } else {
            // Fallback to old key if new structure not present
            const savedPresets = localStorage.getItem("chat_presets");
            if (savedPresets) {
                try {
                    const presets = safeJsonParse(savedPresets, []);
                    const enabledPresets = presets.filter((p: any) => p.enabled);
                    if (enabledPresets.length > 0) {
                        finalSystemPrompt += `\n\n[SYSTEM PRESETS]\n${enabledPresets.map((p: any) => p.content).join("\n\n")}`;
                    }
                } catch (e) {
                    console.error("Failed to load presets", e);
                }
            }
        }

        // --- Random Macro Replacement ---
        // Format: {{random:opt1,opt2,opt3}}
        finalSystemPrompt = finalSystemPrompt.replace(/\{\{random:(.*?)\}\}/g, (match, content) => {
            const options = content.split(',').map((s: string) => s.trim());
            if (options.length === 0) return "";
            const randomIndex = Math.floor(Math.random() * options.length);
            return options[randomIndex];
        });

        const memoryLimit = persona.memoryTurns || 10;
        // CRITICAL FIX: In text chat mode, filter out hidden call/offline messages
        // to prevent AI from thinking it's still in a call after the call ends.
        // Call/offline messages have isHidden=true + isCall/isOffline flags.
        // System messages (e.g. "视频通话 5:23") are NOT hidden, so they remain as context.
        const isTextMode = !callType;
        const filteredMessages = isTextMode
            ? messages.filter(m => !(m.isHidden && (m.isCall || m.isOffline)))
            : messages;
        const recentMessages = filteredMessages.slice(-memoryLimit * 2);

        // Cross-mode memory: inject hidden offline/call conversation as context summary
        // so the text-chat AI knows what happened during offline meetings and calls.
        // NOTE: handleTriggerAI already injects this via worldBookContext for foreground paths,
        // but callers like BackgroundSimulation bypass handleTriggerAI and need this fallback.
        // When worldBookContext already contains the memory, skip to avoid duplication.
        let crossModeMemory = "";
        if (isTextMode && !(worldBookContext && worldBookContext.includes("[OFFLINE/CALL MEETING MEMORY]"))) {
            const hiddenMsgs = messages
                .filter(m => m.isHidden && (m.isCall || m.isOffline) && m.type !== "system" && m.type !== "recalled")
                .slice(-30);
            if (hiddenMsgs.length > 0) {
                const summary = hiddenMsgs.map(m => {
                    const speaker = m.isMe ? (userMask.nickname || "用户") : persona.name;
                    const modeTag = m.isCall ? "[通话]" : "[线下见面]";
                    const text = m.type === "image" ? `[图片: ${m.imageDescription || "图片"}]` : (m.text || "").substring(0, 200);
                    return `${modeTag} ${speaker}: ${text}`;
                }).join("\n");
                crossModeMemory = `\n\n[CROSS-MODE MEMORY / 跨模式记忆]\n(The following happened during voice/video calls or offline meetings. This is CONTEXT ONLY — you are currently in TEXT CHAT mode. Do NOT act as if you are in a call or meeting right now. But DO remember what was said and maintain emotional/relationship continuity.)\n${summary}`;
            }
        }

        const apiMessages = [
            { role: "system", content: finalSystemPrompt + crossModeMemory },
            ...recentMessages.map(m => {
                if (m.type === "system") {
                    return { role: "system", content: m.text };
                }
                if (m.isMe && m.type === "image" && m.imageUrl && !m.isCamera) {
                    // Use Multimodal content format for better vision support
                    return {
                        role: "user",
                        content: [
                            { type: "text", text: "[用户发送了一张图片]\n请仔细观察这张图片，描述你看到了什么，自然地回应。" },
                            { type: "image_url", image_url: { url: m.imageUrl } }
                        ]
                    };
                }
                
                let content = m.text;
                if (m.type === "sticker") {
                    if (m.diceResult) {
                        // Include actual dice result with explicit sender name so AI clearly knows who rolled what
                        const senderName = m.isMe ? (userMask.nickname || "用户") : (persona.name || "角色");
                        content = `[互动表情:骰子] ${senderName}投出了骰子，点数是${m.diceResult}`;
                    } else if (m.rpsChoice || m.rpsResult) {
                        // Include actual RPS choice with explicit sender name so AI clearly knows who chose what
                        const rpsMap: Record<string, string> = {"rock":"石头","paper":"布","scissors":"剪刀"};
                        const choice = m.rpsChoice ? (rpsMap[m.rpsChoice] || m.rpsChoice) : "未知";
                        const senderName = m.isMe ? (userMask.nickname || "用户") : (persona.name || "角色");
                        content = `[互动表情:猜拳] ${senderName}出了${choice}`;
                    } else {
                        content = `[Sticker: ${m.stickerDesc || "sticker"}]`;
                    }
                } else if (m.type === "redpacket") {
                    const status = m.redpacketStatus === 'received' ? ' (Accepted)' : m.redpacketStatus === 'returned' ? ' (Returned)' : ' (Pending)';
                    content = `[REDPACKET: ${m.redpacketAmount}元, Message: "${m.redpacketMessage}"]${status}`;
                } else if (m.type === "namecard") {
                    content = `[名片推荐: ${m.namecardName || ""}${m.namecardDesc ? ` - ${m.namecardDesc}` : ""}]`;
                } else if (m.type === "chatlog") {
                    const entries = m.chatlogEntries || [];
                    const preview = entries.slice(0, 4).map(e => `${e.name}: ${e.text}`).join(" / ");
                    content = `[转发的聊天记录: "${m.chatlogTitle || "聊天记录"}" — ${preview}${entries.length > 4 ? ` ...共${entries.length}条` : ""}]`;
                } else if (m.type === "recalled") {
                    if (m.recalledBy === "ai") {
                        content = `[Recalled Message: ${m.text}]`;
                    } else {
                        content = `[User Recalled Message]`;
                    }
                }

                // Apply regex scripts: placement=0 for user input, placement=1 for AI output
                if (persona.regexScripts && persona.regexScripts.length > 0) {
                    const placement = m.isMe ? 0 : 1;
                    content = applyRegexScripts(content, persona.regexScripts, placement, persona.name, userMask.nickname);
                }

                return {
                    role: m.isMe ? "user" : "assistant",
                    content: content
                };
            })
        ];

        // Reroll diversity: inject a system hint and boost temperature
        if (isReroll) {
            const rerollHints = [
                "用户重新生成了你的回复。请给出一个完全不同的回答——换一种语气、情绪、话题角度或说话方式。不要重复之前的回复。",
                "用户对你上次的回复不满意并请求重新生成。请大幅改变你的回应方式（比如换情绪、换角度、换句式）。",
                "这是重Roll请求。严禁输出与上次相同或相似的内容。尝试不同的情绪反应、话题方向或表达风格。",
                "重新生成回复。要求：内容必须与之前完全不同。可以改变情绪（开心↔生气↔撒娇↔冷淡）、话题、说话长度、或用不同的梗/表情。"
            ];
            apiMessages.push({
                role: "system",
                content: rerollHints[Math.floor(Math.random() * rerollHints.length)]
            });
        }

        const rerollTempBoost = isReroll ? 0.15 : 0;
        const finalTemperature = Math.min(config.temperature + rerollTempBoost, 2.0);

        const nBase = normalizeBaseUrl(config.baseUrl);
        const chatUrl = nBase.endsWith('/v1') ? `${nBase}/chat/completions` : `${nBase}/v1/chat/completions`;

        const requestBody = JSON.stringify({
            model: config.model,
            messages: apiMessages,
            temperature: finalTemperature,
            max_tokens: 16384
        });
        const requestHeaders = {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${config.apiKey}`
        };

        // Helper: extract reply text from a parsed API response object
        const extractReply = (d: any): string | undefined | null => {
            return d.choices?.[0]?.message?.content
                ?? d.choices?.[0]?.message?.reasoning_content
                ?? d.choices?.[0]?.text
                ?? undefined;
        };

        let response;
        let resolvedUrl = chatUrl;
        try {
            await waitForRateSlot();
            response = await apiFetch(chatUrl, {
                method: "POST",
                headers: requestHeaders,
                body: requestBody
            }, 60000);
            
            // If 404, try alternate URL pattern
            if (!response.ok && response.status === 404) {
                resolvedUrl = nBase.endsWith('/v1')
                    ? `${nBase.slice(0, -3)}/chat/completions`
                    : `${nBase}/chat/completions`;
                response = await apiFetch(resolvedUrl, {
                    method: "POST",
                    headers: requestHeaders,
                    body: requestBody
                }, 60000);
            }
        } catch (err: any) {
            console.error("Fetch error:", err);
            console.warn("Falling back to mock response due to API error");
            await new Promise(r => setTimeout(r, 1000));
            
            const mockReplies = [
                `[模拟回复] 哎呀，连不上网了？|||不过没关系，我是 ${persona.name}，我会一直在这里陪你的！`,
                `[模拟回复] 你的 API Key 好像有问题哦。|||要不要去设置里检查一下？`,
                `[模拟回复] 虽然听不到你在说什么...|||但我猜你肯定是在夸我可爱！`,
                `[模拟回复] 呼叫失败！|||检查控制台 (F12) 的具体报错信息。`
            ];
            const randomReply = mockReplies[Math.floor(Math.random() * mockReplies.length)];
            
            onSuccess(randomReply);
            return;
        }

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error?.message || `API Error: ${response.status}`);
        }

        let data = await response.json();
        let reply = extractReply(data);

        // ── Retry once on empty response (completion_tokens: 0) ──
        if (reply === undefined || reply === null || (typeof reply === "string" && reply.trim() === "")) {
            console.warn("Empty AI response (attempt 1), retrying once…", JSON.stringify(data).slice(0, 200));
            try {
                await new Promise(r => setTimeout(r, 600));
                await waitForRateSlot();
                const retryResp = await apiFetch(resolvedUrl, {
                    method: "POST",
                    headers: requestHeaders,
                    body: requestBody
                }, 60000);
                if (retryResp.ok) {
                    const retryData = await retryResp.json();
                    const retryReply = extractReply(retryData);
                    if (retryReply !== undefined && retryReply !== null && retryReply.trim() !== "") {
                        data = retryData;
                        reply = retryReply;
                        console.info("Retry succeeded — got non-empty response.");
                    }
                }
            } catch (retryErr) {
                console.warn("Retry fetch failed:", retryErr);
            }
        }

        // Final fallback after retry
        if (reply === undefined || reply === null || (typeof reply === "string" && reply.trim() === "")) {
            console.error("Empty AI Response after retry:", JSON.stringify(data).slice(0, 300));
            if (data.id && data.created) {
                // Valid API response but model returned nothing — give user actionable message
                reply = `[${persona.name}似乎不知道该说什么…]|||（AI 返回了空回复，可尝试重新发送或换个话题）`;
            } else {
                throw new Error(`Empty response from AI. Raw: ${JSON.stringify(data).slice(0, 100)}`);
            }
        }
        
        if (reply !== undefined && reply !== null) {
            let processedReply = String(reply);

            // Normalize interactive sticker formats before any processing
            processedReply = processedReply.replace(/\[Sticker:\s*骰子[^\]]*\]/gi, '[Sticker:骰子]');
            processedReply = processedReply.replace(/\[Sticker:\s*(?:猜拳|石头|剪刀|布)[^\]]*\]/gi, '[Sticker:猜拳]');
            processedReply = processedReply.replace(/\[表情包:\s*\[骰子\][^\]]*\]/gi, '[Sticker:骰子]');
            processedReply = processedReply.replace(/\[表情:\s*骰子[^\]]*\]/gi, '[Sticker:骰子]');
            processedReply = processedReply.replace(/\[表情包:\s*\[猜拳\][^\]]*\]/gi, '[Sticker:猜拳]');
            processedReply = processedReply.replace(/\[表情:\s*猜拳[^\]]*\]/gi, '[Sticker:猜拳]');
            // Safari-compatible: avoid lookbehinds (?<!...) which crash on iOS < 16.4.
            // Use callback to check preceding text instead.
            processedReply = processedReply.replace(/\[骰子\](?!\s*\d)/gi, (match, offset) => {
                const before = processedReply.substring(Math.max(0, offset - 9), offset);
                return /Sticker:\s*$/i.test(before) ? match : '[Sticker:骰子]';
            });
            processedReply = processedReply.replace(/\[猜拳\]/gi, (match, offset) => {
                const before = processedReply.substring(Math.max(0, offset - 9), offset);
                return /Sticker:\s*$/i.test(before) ? match : '[Sticker:猜拳]';
            });
            processedReply = processedReply.replace(/\[(石头|剪刀|布)\]/gi, '[Sticker:猜拳]');

            // Remove <think> blocks if present
            processedReply = processedReply.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

            // Post-process: If AI sent a dice/RPS sticker, strip any false result claims from text segments
            // This prevents the AI from saying "我投了5点" when the system will roll a different number
            const hasDiceSticker = /\[Sticker:骰子\]/i.test(processedReply);
            const hasRpsSticker = /\[Sticker:猜拳\]/i.test(processedReply);
            // Safari-compatible: protect [互动表情:...] blocks from being modified
            // by temporarily replacing them with placeholders before stripping false claims.
            const interactivePlaceholders: string[] = [];
            processedReply = processedReply.replace(/\[互动表情[^\]]*\]/g, (m) => {
                interactivePlaceholders.push(m);
                return `__INTERACTIVE_${interactivePlaceholders.length - 1}__`;
            });

            if (hasDiceSticker) {
                // Remove false dice number claims from non-sticker segments
                // Comprehensive patterns covering common AI deviations:
                //   投了X点, 掷出了X, 得到了X点, 摇到了X点, 摇出了X, 点数是X, 骰子X点,
                //   扔了X点, 丢出了X, 开出了X, 落在X, 停在X, 转到了X, got a X, shows X, etc.
                processedReply = processedReply.replace(
                    /(?:(?:投了?(?:个)?|掷了?(?:个)?|掷出了?|摇到了?|摇出了?|得到了?|出了|扔了?(?:个)?|扔出了?|丢了?(?:个)?|丢出了?|开出了?|开到了?|停在了?|停到了?|落在了?|落定(?:为|在)?|转到了?|转出了?|rolled|got(?:\s+a)?|shows?)[\s.]*\**([1-6])\**[\s.]*点?|(?:点数|结果|数字)[\s]*(?:是|为|[:：])[\s]*\**([1-6])\**|是[\s]*\**([1-6])\**[\s]*点|骰子[\s]*(?:显示|停在|落在|落定|转到|是)?[\s]*\**([1-6])\**[\s]*点?)/gi,
                    (match) => match.replace(/\**[1-6]\**/g, '...')
                );
                // Remove entire filler segments that only describe dice result
                processedReply = processedReply.replace(
                    /\|\|\|\s*(?:我?(?:投|掷|摇|扔|丢|开|转)[了出到在定]*(?:个)?[\s.]*\.{3}[\s.]*点?[！!。.~]*)\s*(?=\|\|\||$)/gi,
                    ''
                );
            }
            if (hasRpsSticker) {
                // Remove false RPS choice claims: "我出石头", "出了剪刀", "选了布", "出拳：石头", "亮出石头",
                // "比了石头", "甩出剪刀", "threw rock", "gave scissors", "played paper", etc.
                processedReply = processedReply.replace(
                    /(?:我?(?:出了?|选了?|亮出了?|给出了?|选择了?|丢出了?|比了?|甩出了?|threw|gave|played)(?:个|一个|a|an)?\s*)(石头|剪刀|布|rock|paper|scissors)/gi,
                    (match) => match.replace(/石头|剪刀|布|rock|paper|scissors/gi, '...')
                );
                processedReply = processedReply.replace(
                    /(?:出拳|猜拳结果|我的选择|my\s*choice|result)\s*[：:]\s*(石头|剪刀|布|rock|paper|scissors)/gi,
                    (match) => match.replace(/石头|剪刀|布|rock|paper|scissors/gi, '...')
                );
                // Remove segments that are purely RPS result commentary
                processedReply = processedReply.replace(
                    /\|\|\|\s*(?:我?(?:出了?|选了?|亮出了?|比了?|甩出了?|threw|gave|played)(?:个)?\s*\.{3}[！!。.~]*)\s*(?=\|\|\||$)/gi,
                    ''
                );
            }

            // Restore [互动表情:...] placeholders after dice/RPS stripping
            processedReply = processedReply.replace(/__INTERACTIVE_(\d+)__/g, (_, idx) => {
                return interactivePlaceholders[parseInt(idx)] || '';
            });

            // Apply regex scripts to AI output (placement=1)
            if (persona.regexScripts && persona.regexScripts.length > 0) {
                processedReply = applyRegexScripts(processedReply, persona.regexScripts, 1, persona.name, userMask.nickname);
            }

            // Extract Mind Read JSON if present
            if (onMindReadUpdate) {
                const mindReadMatch = processedReply.match(/<<<MIND_READ_JSON>>>([\s\S]*?)<<<END_MIND_READ>>>/);
                if (mindReadMatch) {
                    const jsonStr = mindReadMatch[1].trim();
                    try {
                        const parsed = JSON.parse(jsonStr);
                        onMindReadUpdate(parsed);
                        // Remove the JSON block from the visible reply
                        processedReply = processedReply.replace(/<<<MIND_READ_JSON>>>[\s\S]*?<<<END_MIND_READ>>>/, "").trim();
                    } catch (e) {
                        console.error("Failed to parse embedded Mind Read JSON", e);
                    }
                }
            }
            
            // Clean up empty split segments
            const segments = processedReply.split("|||").map(s => s.trim()).filter(s => s);
            if (segments.length === 0) {
                 onSuccess("...");
                 return;
            }

            if (disableAutoSplit) {
                onSuccess(processedReply);
            } else {
                onSuccess(processedReply);
            }
        } else {
            // Should be unreachable now due to check above, but safe fallback
             throw new Error("Empty response from AI (No content found)");
        }
    } catch (e: any) {
        console.error("AI Call Failed", e);
        onFailure(e.message || "请求失败");
    }
};

export const generatePersonaWithAI = async (
    description: string,
    onSuccess: (persona: Partial<Persona>) => void,
    onFailure: (err: string) => void
) => {
    try {
        const config = getActiveConfig();
        if (!config) {
            // DEMO MODE: return a mock persona
            console.info("[Demo Mode] No API config, returning mock persona");
            await new Promise(r => setTimeout(r, 600));
            onSuccess({
                name: description.slice(0, 8) || "新角色",
                desc: description || "这是一个演示角色",
                avatar: `https://i.pravatar.cc/150?u=${Date.now()}`,
                status: "online" as const,
                firstMessage: `你好呀～我是${description.slice(0, 4) || "新朋友"}，很高兴认识你！`,
            });
            return;
        }

        const prompt = `
Generate a Persona JSON based on this description: "${description}"

Required JSON Format:
{
    "name": "Name (Chinese)",
    "age": "Age string",
    "avatar": "Keyword for avatar generation (English)",
    "desc": "Detailed personality description and behavior rules (Chinese, see below)",
    "remark": "Nickname (Chinese)",
    "firstMessage": "Greeting message (Chinese, must match the character's speaking style)",
    "gender": "male/female/other",
    "isStranger": false,
    "worldBookIds": [],
    "language": "Native Language (e.g. Chinese, English, Japanese)"
}

**CRITICAL for "desc" field:**
The desc must include ALL of the following sections:
1. 基本信息 (name, age, identity, background)
2. 性格特点 (personality — include flaws, contradictions, bad moods, NOT just positive traits)
3. 说话风格 (speaking style — MUST be specific and distinctive: sentence structure patterns, common phrases/口头禅, tone, whether they use slang/formal/sarcastic/cold/playful language, texting habits like emoji usage or lack thereof, typing speed implications)
4. 行为习惯 (behavioral patterns, quirks)

The character should feel like a REAL person — with edges, flaws, contradictions, and bad days. 
Do NOT create a generic "nice and friendly" character. They should have a distinctive voice.
Example speaking styles: "说话简短冷淡，从不用表情包，回复慢" or "喜欢用~和颜文字，语气很嗲但生气时会突然变得很毒舌" or "满嘴跑火车，经常说到一半跑题"

Return ONLY the JSON.
`;

        const nBase2 = normalizeBaseUrl(config.baseUrl);
        const chatUrl2 = nBase2.endsWith('/v1') ? `${nBase2}/chat/completions` : `${nBase2}/v1/chat/completions`;
        
        await waitForRateSlot();
        const response = await apiFetch(chatUrl2, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${config.apiKey}`
            },
            body: JSON.stringify({
                model: config.model,
                messages: [
                    { role: "system", content: "You are a JSON generator." },
                    { role: "user", content: prompt }
                ],
                temperature: 0.7
            })
        }, 30000);

        const data = await response.json();
        let content = data.choices?.[0]?.message?.content;
        
        if (!content && data.choices?.[0]?.message?.reasoning_content) {
             content = "{}"; // Fallback empty json
        }
        
        if (!content && data.choices?.[0]?.text) {
             content = data.choices[0].text;
        }

        if (content) {
            const jsonStr = content.replace(/```json/g, "").replace(/```/g, "").trim();
            try {
                const persona = JSON.parse(jsonStr);
                onSuccess(persona);
            } catch (e) {
                onFailure("JSON 解析失败: " + (e as Error).message);
            }
        } else {
            onFailure("Empty response");
        }
    } catch (e: any) {
        onFailure(e.message);
    }
};

export const generateNearbyListWithAI = async (
    onSuccess: (data: any[]) => void,
    onFailure: (err: string) => void,
    userGender: string = "unknown",
    worldBookContext: string = ""
) => {
    try {
        const config = getActiveConfig();
        if (!config) {
            // DEMO MODE: return mock nearby list
            console.info("[Demo Mode] No API config, returning mock nearby list");
            await new Promise(r => setTimeout(r, 500));
            onSuccess(DEMO_NEARBY);
            return;
        }

        const userContext = userGender && userGender !== "unknown" 
        ? `\n**USER CONTEXT**: The user playing this game is **${userGender}**. Please tailor the interactions accordingly.` 
        : "";

        const worldBookSection = worldBookContext 
        ? `\n\n**WORLD SETTING / LORE (世界观设定)**:
The following world book entries define the setting. ALL generated characters MUST exist within and conform to this world.
Their backgrounds, species, abilities, language style, and behavior should naturally reflect these lore entries.
---
${worldBookContext}
---
IMPORTANT: Characters should feel like they BELONG in this world. Reference specific lore elements in their names, signatures, and first messages.`
        : "";

        const prompt = `
You are a creative writer for a roleplay simulation game.
Task: Generate 8-10 "People Nearby" profiles.
${userContext}${worldBookSection}

CRITICAL INSTRUCTION:
The user wants a "Living World" (活人感) and "Randomness" (随机性).

**GUIDELINES FOR VARIETY (DO NOT USE FIXED TEMPLATES)**:
1. **DIVERSE GENDERS**: 
   - Mix it up! Male, Female, Non-binary, Unknown.
${worldBookContext ? `   - Ensure a good gender balance across all species/races/factions in the world.` : `   - For Supernatural roles (Succubus, Vampire, Fox Spirit), ensure 50% are MALE and 50% are FEMALE.
   - Example: A Male Incubus (男魅魔) is just as valid as a Female Succubus.`}
   
2. **CREATIVE NICKNAMES**:
${worldBookContext ? `   - Nicknames MUST reflect the world setting's culture, era, and lore.
   - Use names that inhabitants of this world would actually use as online handles or aliases.
   - Mix styles: some use in-world titles/ranks (e.g. "第七席·暗刃", "见习炼金术士"), some use lore-flavored poetic aliases (e.g. "深渊的低语者", "被遗忘的星辰"), some use casual in-world slang or faction references.
   - Can still include emojis or symbols, but they should fit the world's aesthetic.
   - Do NOT use modern internet slang or generic handles that break immersion.` : `   - Use emojis, slang, abstract symbols, poetic phrases, or messy random characters.
   - Avoid generic names like "Li Ming".`}

3. **ALIVE FIRST MESSAGES**:
${worldBookContext ? `   - Write messages that feel like in-world communications: rumors, requests for help, faction gossip, quest hints, or casual chatter between world inhabitants.
   - The tone and vocabulary should match the world's setting (e.g. medieval, sci-fi, urban fantasy).
   - Still feel natural and alive — use casual speech, incomplete sentences, or in-world slang.` : `   - Write messages that feel like *status updates*, *accidental sends*, *mumbling*, or *direct solicitations*.
   - Use typos, broken sentences, or slang to feel human.`}
   
4. **ROLE DISTRIBUTION**:
${worldBookContext ? `   - Since a WORLD SETTING is provided above, ALL characters should be residents/inhabitants of that world.
   - Their roles, species, social classes, and abilities should be derived from the lore entries.
   - Still maintain variety: mix different factions, social classes, species, and personalities from the lore.
   - Some characters can be minor/background NPCs (shopkeepers, guards, passersby) while others can be important or mysterious.` : `   - 30% Supernatural (Ghosts, Aliens, Monsters, Dieties).
   - 40% Interesting Humans (Gossips, Workers, Drunks, Hobbyists, Neighbors).
   - 20% Weirdos (Time Travelers, Chuunibyou, Fugitives).
   - 10% Obsessive/Dark (Stalkers, Yanderes).`}

**OUTPUT REQUIREMENTS:**
1. **Language**: ALL TEXT MUST BE IN SIMPLIFIED CHINESE.
2. **firstMessage**: HIGH IMPACT.
3. **originalMessage**: Native format if foreign.
${worldBookContext ? `4. **Distance**: Use in-world distances or location descriptions that fit the setting (e.g. "城墙外三里", "传送门另一侧", "B-7区走廊尽头").
5. **signature**: Should read like an in-world status — faction mottos, personal creeds, quest statuses, or lore-flavored moods.
6. **avatarKeyword**: Should reflect the character's in-world appearance (species, armor, attire, etc).` : `4. **Distance**: Creative Chinese distances.`}

Output STRICTLY valid JSON array of objects:
{
  "name": "${worldBookContext ? 'Lore-fitting nickname (in-world name/title/alias)' : 'Nickname (Creative & Random)'}",
  "gender": "male/female/other",
  "distance": "${worldBookContext ? 'In-world distance/location (Chinese)' : 'Distance (Chinese)'}",
  "signature": "${worldBookContext ? 'In-world bio/status (Chinese)' : 'Bio/Status (Chinese)'}",
  "firstMessage": "Message (Chinese)",
  "originalMessage": "Original Message (English/Alien/Code) OR null",
  "avatarKeyword": "English visual keyword",
  "language": "Primary language"
}

Reply ONLY with the JSON array.
`.trim();

        const data = await apiChatCompletions(config, {
            model: config.model,
            messages: [
                { role: "system", content: "You are a JSON generator. Reply ONLY with a valid JSON array, no explanation." },
                { role: "user", content: prompt }
            ],
            temperature: 1.1,
            max_tokens: 8000
        }, 90000);

        let content = data.choices?.[0]?.message?.content;
        
        // Fallback for reasoning models: try to extract JSON from reasoning_content
        if (!content && data.choices?.[0]?.message?.reasoning_content) {
            const reasoning = data.choices[0].message.reasoning_content;
            // Some reasoning models put the final answer in reasoning_content
            const jsonMatch = reasoning.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
                content = jsonMatch[0];
            }
        }
        
        if (!content) {
             // Fallback to text (legacy)
             if (data.choices?.[0]?.text) content = data.choices[0].text;
             else throw new Error("AI 返回内容为空，可能是 max_tokens 不足或模型不支持 JSON 输出");
        }

        try {
            let cleanContent = content;
            if (cleanContent.includes("```json")) {
                cleanContent = cleanContent.split("```json").join("");
            }
            if (cleanContent.includes("```")) {
                cleanContent = cleanContent.split("```").join("");
            }
            cleanContent = cleanContent.trim();
            
            const firstBracket = cleanContent.indexOf('[');
            const lastBracket = cleanContent.lastIndexOf(']');
            if (firstBracket !== -1 && lastBracket !== -1) {
                cleanContent = cleanContent.substring(firstBracket, lastBracket + 1);
            }

            const parsed = JSON.parse(cleanContent);
            if (Array.isArray(parsed)) {
                onSuccess(parsed);
                return;
            }
            onFailure("Invalid JSON Format");

        } catch (e) {
            console.warn("JSON Parse Failed", e);
            onFailure("JSON 解析失败");
        }

    } catch (e: any) {
        console.warn("API Error in generateNearbyListWithAI:", e.message);
        onFailure(e.message || "请求失败");
    }
};

export const generateScheduleWithAI = async (
    persona: Persona,
    userMask: UserMask,
    worldBookEntries: WorldBookEntry[],
    chatHistory: Message[],
    onSuccess: (schedule: ScheduleItem[]) => void,
    onFailure: (err: string) => void
) => {
    try {
        const config = getActiveConfig();
        if (!config) {
            // DEMO MODE: return mock schedule
            console.info("[Demo Mode] No API config, returning mock schedule");
            await new Promise(r => setTimeout(r, 400));
            onSuccess([
                { time: "07:30", activity: "起床洗漱" },
                { time: "08:00", activity: "吃早餐" },
                { time: "09:00", activity: "工作/学习" },
                { time: "12:00", activity: "午餐" },
                { time: "13:00", activity: "午休" },
                { time: "14:00", activity: "继续工作" },
                { time: "18:00", activity: "下班，晚餐" },
                { time: "19:30", activity: "散步/运动" },
                { time: "21:00", activity: "追剧/看书" },
                { time: "23:00", activity: "准备入睡" },
            ]);
            return;
        }

        const now = new Date();
        const weekDay = now.toLocaleDateString('zh-CN', { weekday: 'long' });

        const worldContext = worldBookEntries.map(e => `[${e.title}]: ${e.content}`).join("\n");
        
        // Process recent chat history for context
        const recentHistoryText = chatHistory.slice(-20).map(m => 
            `[${m.isMe ? userMask.nickname : persona.name}]: ${m.text}`
        ).join("\n");

        const prompt = `
Generate a Daily Schedule (24h) for the character based on their settings, world lore, and RECENT PLOT DEVELOPMENTS.

[CHARACTER]
Name: ${persona.name}
Description: ${persona.desc}
Role: ${persona.remark || "Unknown"}

[WORLD LORE]
${worldContext}

[RECENT PLOT / CHAT CONTEXT]
The following is the recent interaction history. You MUST incorporate any agreed-upon events (e.g. meeting times, dates, specific tasks mentioned) into the schedule.
${recentHistoryText}

[CURRENT CONTEXT]
Today is ${weekDay}.

INSTRUCTIONS:
1. Create a realistic daily routine consistent with the character's job, personality, and species.
2. IMPORTANT: If the chat history mentions a date, meeting, or specific activity for "today", YOU MUST SCHEDULE IT at the correct time.
3. If they are a student, include classes. If a vampire, they sleep during the day. If a worker, include work hours.
4. Include "Interaction Windows" where they might be free to chat.
5. Output 6-10 schedule items.

REQUIRED JSON FORMAT:
[
  {
    "id": "unique_id",
    "time": "HH:MM",
    "activity": "Description of activity (Chinese)"
  }
]

Return ONLY the JSON array.
`;

        const nBase4 = normalizeBaseUrl(config.baseUrl);
        const chatUrl4 = nBase4.endsWith('/v1') ? `${nBase4}/chat/completions` : `${nBase4}/v1/chat/completions`;
        
        await waitForRateSlot();
        const response = await apiFetch(chatUrl4, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${config.apiKey}`
            },
            body: JSON.stringify({
                model: config.model,
                messages: [
                    { role: "system", content: "You are a JSON generator." },
                    { role: "user", content: prompt }
                ],
                temperature: 0.8
            })
        }, 30000);

        const data = await response.json();
        let content = data.choices?.[0]?.message?.content;
        
        if (!content && data.choices?.[0]?.message?.reasoning_content) {
             content = "[]";
        }
        
        if (!content && data.choices?.[0]?.text) {
             content = data.choices[0].text;
        }

        if (content) {
            let cleanContent = content.replace(/```json/g, "").replace(/```/g, "").trim();
            const firstBracket = cleanContent.indexOf('[');
            const lastBracket = cleanContent.lastIndexOf(']');
            if (firstBracket !== -1 && lastBracket !== -1) {
                cleanContent = cleanContent.substring(firstBracket, lastBracket + 1);
            }

            try {
                const parsed = JSON.parse(cleanContent);
                if (Array.isArray(parsed)) {
                    // Ensure IDs are unique
                    const schedule = parsed.map((item: any, index: number) => ({
                        ...item,
                        id: Date.now().toString() + index
                    }));
                    onSuccess(schedule);
                } else {
                    onFailure("Invalid JSON Format");
                }
            } catch(e) {
                onFailure("JSON Parse Error");
            }
        } else {
            onFailure("Empty response");
        }
    } catch (e: any) {
        onFailure(e.message);
    }
};

export const generateMindRead = async (
    history: Message[],
    persona: Persona,
    userMask: UserMask,
    onSuccess: (data: any) => void,
    onFailure: (err: string) => void,
    previousMindRead?: any
) => {
    try {
        const config = getActiveConfig();
        if (!config) {
            // DEMO MODE: return mock mind read
            console.info("[Demo Mode] No API config, returning mock mind read");
            return onSuccess({
                mood: "开心",
                moodEmoji: "😊",
                innerThought: "和这个人聊天真有趣",
                affection: previousMindRead?.affection ?? 60,
                trust: previousMindRead?.trust ?? 55,
                desire: "想继续聊下去",
            });
        }

        const recentHistory = history.slice(-10).map(m => `${m.isMe ? userMask.nickname : persona.name}: ${m.text}`).join("\n");

    let prevBlock = "";
    if (previousMindRead && typeof previousMindRead === "object") {
        prevBlock = `
[PREVIOUS STATE — evolve naturally from these values]
affection: ${previousMindRead.affection ?? "unknown"}, affectionDesc: "${previousMindRead.affectionDesc || "unknown"}", mood: "${previousMindRead.mood || "unknown"}", bodyStatus: "${previousMindRead.bodyStatus || "unknown"}", hiddenNickname: "${previousMindRead.hiddenNickname || "unknown"}"

CONTINUITY: Affection changes ±1~5 normally, ±10~15 only for extreme events. Do NOT jump randomly.
`;
    }

    const prompt = `
Analyze the current state of ${persona.name} based on the chat history.

[CHAT HISTORY]
${recentHistory}

[CHARACTER]
Name: ${persona.name}
Desc: ${persona.desc}
${prevBlock}
Generate a JSON object describing their INNER thoughts and state.
CRITICAL: ALL fields MUST be in Chinese (Simplified), even if the character is foreign (American, Japanese, Korean, etc.). Their inner voice is ALWAYS Chinese. No exceptions.
Format:
{
  "bodyStatus": "Physical state (Chinese)",
  "affection": 0-100 (number),
  "affectionDesc": "Feeling level (Chinese)",
  "innerThought": "Inner monologue (Chinese)",
  "deepDesires": "Hidden desires (Chinese)",
  "mood": "Emoji + Mood (Chinese)",
  "hiddenNickname": "Secret nickname for user (Chinese)",
  "impulse": "Suppressed impulse (Chinese)"
}
Return ONLY the JSON object. Do not explain.
`;

        const nBase5 = normalizeBaseUrl(config.baseUrl);
        const chatUrl5 = nBase5.endsWith('/v1') ? `${nBase5}/chat/completions` : `${nBase5}/v1/chat/completions`;
        
        await waitForRateSlot();
        const response = await apiFetch(chatUrl5, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${config.apiKey}`
            },
            body: JSON.stringify({
                model: config.model,
                messages: [
                    { role: "system", content: "You are a JSON generator. Output only valid JSON." },
                    { role: "user", content: prompt }
                ],
                temperature: 0.7
            })
        }, 30000);

        const data = await response.json();
        let content = data.choices?.[0]?.message?.content;
        
        if (!content && data.choices?.[0]?.message?.reasoning_content) {
             content = "{}";
        }
        
        if (!content && data.choices?.[0]?.text) {
             content = data.choices[0].text;
        }

        if (content) {
            let jsonStr = content;
            // Filter <think> tags
            jsonStr = jsonStr.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
            // Filter markdown
            jsonStr = jsonStr.replace(/```json/g, "").replace(/```/g, "").trim();
            // Try to find object if surrounded by text
            const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                jsonStr = jsonMatch[0];
            }
            
            const parsed = JSON.parse(jsonStr);
            onSuccess(parsed);
        } else {
            onFailure("Empty response");
        }
    } catch (e: any) {
        onFailure(e.message);
    }
};

export const generateSummary = async (
    promptTemplate: string,
    content: string,
    onSuccess: (summary: string) => void,
    onFailure: (err: string) => void
) => {
    try {
        const config = getActiveConfig();
        if (!config) {
            // DEMO MODE: return mock summary
            console.info("[Demo Mode] No API config, returning mock summary");
            return onSuccess("（演示模式）两人进行了友好的日常对话，互相关心了近况，气氛轻松愉快。");
        }

        // Build final prompt: replace {{CONTENT}} placeholder with actual content
        let finalPrompt = promptTemplate;
        if (finalPrompt.includes("{{CONTENT}}")) {
            finalPrompt = finalPrompt.replace("{{CONTENT}}", content);
        } else {
            // No placeholder — append content after the prompt
            finalPrompt = `${finalPrompt}\n\n${content}`;
        }
        
        const nBase6 = normalizeBaseUrl(config.baseUrl);
        const chatUrl6 = nBase6.endsWith('/v1') ? `${nBase6}/chat/completions` : `${nBase6}/v1/chat/completions`;
        await waitForRateSlot();
        const response = await apiFetch(chatUrl6, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${config.apiKey}` },
            body: JSON.stringify({
                model: config.model,
                messages: [{ role: "user", content: finalPrompt }]
            })
        }, 30000);
        const data = await response.json();
        onSuccess(data.choices?.[0]?.message?.content || "Summary failed");
    } catch (e) {
        onFailure("Summary Error");
    }
};