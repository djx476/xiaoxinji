/**
 * NovelAI Image Generation Service
 * 
 * Calls NovelAI's /ai/generate-image endpoint.
 * Response is a zip file containing the generated PNG image.
 * 
 * Supports both V3 and V4 model families with their respective parameter formats.
 */
import JSZip from "jszip";
import { dualSave, dualLoadSync } from "./dbStorage";

export interface NovelAIConfig {
  apiKey: string;
  model: string;           // e.g. "nai-diffusion-3", "nai-diffusion-4-curated-preview"
  resolution: string;      // e.g. "384x640", "512x768", "640x640"
  positivePrompt: string;  // Global quality/style tags prepended to every generation
  negativePrompt: string;
  enabled: boolean;
  sampler: string;         // e.g. "k_euler", "k_euler_ancestral", "k_dpmpp_2m"
  steps: number;           // 20-28 typical
  cfgScale: number;        // guidance scale, 4-7 typical
  smea: boolean;           // SMEA enabled
  seed: number;            // -1 for random, otherwise fixed seed
  proxyUrl?: string;       // Optional CORS proxy base URL (e.g. "https://your-proxy.example.com")
}

export const DEFAULT_NOVELAI_CONFIG: NovelAIConfig = {
  apiKey: "",
  model: "nai-diffusion-3",
  resolution: "512x768",
  positivePrompt: "masterpiece, best quality, amazing quality, very aesthetic, absurdres",
  negativePrompt: "lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry, artist name",
  enabled: false,
  sampler: "k_euler",
  steps: 28,
  cfgScale: 5,
  smea: true,
  seed: -1,
  proxyUrl: "",
};

export const NOVELAI_MODELS = [
  { id: "nai-diffusion-4-full", name: "NAI Diffusion V4 (Full)" },
  { id: "nai-diffusion-4-curated-preview", name: "NAI Diffusion V4 (Curated)" },
  { id: "nai-diffusion-3", name: "NAI Diffusion V3 (Anime)" },
  { id: "nai-diffusion-3-inpainting", name: "NAI Diffusion V3 (Inpainting)" },
  { id: "nai-diffusion-furry-3", name: "NAI Diffusion Furry V3" },
  { id: "nai-diffusion-2", name: "NAI Diffusion V2" },
  { id: "nai-diffusion", name: "NAI Diffusion V1" },
];

export const NOVELAI_RESOLUTIONS = [
  { id: "384x640", name: "384x640 (小图竖版)", w: 384, h: 640 },
  { id: "512x768", name: "512x768 (标准竖版)", w: 512, h: 768 },
  { id: "512x512", name: "512x512 (小方图)", w: 512, h: 512 },
  { id: "640x640", name: "640x640 (标准方图)", w: 640, h: 640 },
  { id: "768x512", name: "768x512 (标准横版)", w: 768, h: 512 },
  { id: "640x384", name: "640x384 (小图横版)", w: 640, h: 384 },
  { id: "832x1216", name: "832x1216 (大图竖版)", w: 832, h: 1216 },
  { id: "1024x1024", name: "1024x1024 (大方图)", w: 1024, h: 1024 },
  { id: "1216x832", name: "1216x832 (大图横版)", w: 1216, h: 832 },
];

export const NOVELAI_SAMPLERS = [
  { id: "k_euler", name: "Euler" },
  { id: "k_euler_ancestral", name: "Euler Ancestral" },
  { id: "k_dpmpp_2m", name: "DPM++ 2M" },
  { id: "k_dpmpp_2s_ancestral", name: "DPM++ 2S Ancestral" },
  { id: "k_dpmpp_sde", name: "DPM++ SDE" },
  { id: "ddim_v3", name: "DDIM" },
];

/** Load config from localStorage */
export function loadNovelAIConfig(): NovelAIConfig {
  try {
    const saved = dualLoadSync("novelai_config");
    if (saved) {
      return { ...DEFAULT_NOVELAI_CONFIG, ...JSON.parse(saved) };
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_NOVELAI_CONFIG };
}

/** Save config to localStorage */
export function saveNovelAIConfig(config: NovelAIConfig): void {
  // Always write to localStorage directly — bypass dualSave's hydration lock
  try {
    localStorage.setItem("novelai_config", JSON.stringify(config));
  } catch (e) {
    console.error('[saveNovelAIConfig] localStorage write failed:', e);
  }
  dualSave("novelai_config", config);
}

/** Check if NovelAI is properly configured and enabled */
export function isNovelAIEnabled(): boolean {
  const config = loadNovelAIConfig();
  return config.enabled && !!config.apiKey;
}

/** Detect whether a model id belongs to the V4 family */
export function isV4Model(model: string): boolean {
  return model.startsWith("nai-diffusion-4");
}

/**
 * Map V3-only samplers to V4-compatible equivalents.
 * V4 does not support ddim_v3; fall back to k_euler.
 */
function mapSamplerForV4(sampler: string): string {
  const incompatible: Record<string, string> = {
    'ddim_v3': 'k_euler',
    'ddim': 'k_euler',
  };
  return incompatible[sampler] || sampler;
}

/**
 * Build the request body for V4-family models.
 * V4 requires params_version 3, structured v4_prompt / v4_negative_prompt,
 * use_coords, characterPrompts arrays, reference arrays, and V4-specific flags.
 *
 * Key differences from V3:
 * - noise_schedule must be "karras" (V3 uses "native")
 * - deliberate_euler_ancestral_bug: false (required)
 * - prefer_brownian: true (required)
 * - reference_information_extracted_multiple / reference_strength_multiple (required, even if empty)
 * - ddim_v3 sampler is not supported (auto-mapped to k_euler)
 */
function buildV4Body(
  finalPrompt: string,
  config: NovelAIConfig,
  resDef: { w: number; h: number },
  seed: number,
) {
  const v4Sampler = mapSamplerForV4(config.sampler);

  // V4 does NOT support SMEA — force disable to prevent 500
  if (config.smea) {
    console.warn('[NovelAI] SMEA is not supported on V4 models — auto-disabled');
  }

  return {
    input: finalPrompt,
    model: config.model,
    action: "generate",
    parameters: {
      params_version: 3,
      width: resDef.w,
      height: resDef.h,
      scale: config.cfgScale,
      sampler: v4Sampler,
      steps: config.steps,
      seed,
      extra_noise_seed: seed,               // V4 REQUIRED — missing this causes 500
      n_samples: 1,
      ucPreset: 3,                           // V4 uses 3 (None) by default; 0 (Heavy) may inject V3-style UC
      qualityToggle: true,
      sm: false,                             // V4 does NOT support SMEA — always false
      sm_dyn: false,
      dynamic_thresholding: false,
      controlnet_strength: 1,
      legacy: false,
      add_original_image: true,
      cfg_rescale: 0,
      noise_schedule: "karras",
      skip_cfg_above_sigma: null,
      negative_prompt: config.negativePrompt,
      use_coords: false,
      v4_prompt: {
        caption: {
          base_caption: finalPrompt,
          char_captions: [],
        },
        use_coords: false,
        use_order: true,
      },
      v4_negative_prompt: {
        caption: {
          base_caption: config.negativePrompt || "",
          char_captions: [],
        },
        use_coords: false,
        use_order: true,
      },
      characterPrompts: [],
      negativeCharacterPrompts: [],
      reference_information_extracted_multiple: [],
      reference_strength_multiple: [],
      deliberate_euler_ancestral_bug: false,
      prefer_brownian: true,
    },
  };
}

/**
 * Build the request body for V3-family models (V1/V2/V3/Furry).
 */
function buildV3Body(
  finalPrompt: string,
  config: NovelAIConfig,
  resDef: { w: number; h: number },
  seed: number,
) {
  return {
    input: finalPrompt,
    model: config.model,
    action: "generate",
    parameters: {
      params_version: 1,
      width: resDef.w,
      height: resDef.h,
      scale: config.cfgScale,
      sampler: config.sampler,
      steps: config.steps,
      seed,
      n_samples: 1,
      ucPreset: 0,
      qualityToggle: true,
      sm: config.smea,
      sm_dyn: false,
      dynamic_thresholding: false,
      controlnet_strength: 1,
      legacy: false,
      add_original_image: true,
      cfg_rescale: 0,
      noise_schedule: "native",
      legacy_v3_extend: false,
      skip_cfg_above_sigma: null,
      negative_prompt: config.negativePrompt,
    },
  };
}

const NOVELAI_DIRECT_URL = "https://image.novelai.net/ai/generate-image";

// ============================================================
// Chinese → Danbooru Tag Translator
// NovelAI models are trained on English/Danbooru tags.
// Chinese descriptions from the AI must be converted before sending.
// ============================================================

/**
 * Ordered list of Chinese phrase → English Danbooru tag mappings.
 * Order matters: longer/more specific phrases must come FIRST to prevent
 * partial matches (e.g., "粉色长发" before "粉色" and "长发").
 */
const ZH_TO_TAG: [RegExp, string][] = [
  // ─── Compound Hair (color+length/style) ───
  [/粉色长发/g, "pink hair, long hair"],
  [/粉色短发/g, "pink hair, short hair"],
  [/金色长发/g, "blonde hair, long hair"],
  [/金色短发/g, "blonde hair, short hair"],
  [/银色长发/g, "silver hair, long hair"],
  [/银色短发/g, "silver hair, short hair"],
  [/白色长发/g, "white hair, long hair"],
  [/黑色长发/g, "black hair, long hair"],
  [/黑色短发/g, "black hair, short hair"],
  [/红色长发/g, "red hair, long hair"],
  [/蓝色长发/g, "blue hair, long hair"],
  [/紫色长发/g, "purple hair, long hair"],
  [/棕色长发/g, "brown hair, long hair"],
  [/棕色短发/g, "brown hair, short hair"],
  [/绿色长发/g, "green hair, long hair"],
  [/橙色长发/g, "orange hair, long hair"],

  // ─── Hair Styles ───
  [/高马尾/g, "high ponytail"],
  [/低马尾/g, "low ponytail"],
  [/双马尾/g, "twintails"],
  [/马尾辫/g, "ponytail"],
  [/马尾/g, "ponytail"],
  [/丸子头/g, "hair bun"],
  [/双丸子/g, "double bun"],
  [/麻花辫/g, "braid"],
  [/双辫/g, "twin braids"],
  [/辫子/g, "braid"],
  [/编发/g, "braid"],
  [/披肩发/g, "hair over shoulder"],
  [/公主切/g, "hime cut"],
  [/波波头/g, "bob cut"],
  [/齐刘海/g, "blunt bangs"],
  [/斜刘海/g, "side bangs"],
  [/空气刘海/g, "see-through bangs"],
  [/刘海/g, "bangs"],
  [/卷发/g, "curly hair"],
  [/波浪发/g, "wavy hair"],
  [/直发/g, "straight hair"],
  [/碎发/g, "messy hair"],
  [/湿发/g, "wet hair"],
  [/散发/g, "hair down"],
  [/盘发/g, "hair up, updo"],
  [/头发凌乱/g, "messy hair"],

  // ─── Hair Colors (standalone) ───
  [/粉色头发/g, "pink hair"],
  [/粉发/g, "pink hair"],
  [/金发/g, "blonde hair"],
  [/银发/g, "silver hair"],
  [/白发/g, "white hair"],
  [/黑发/g, "black hair"],
  [/红发/g, "red hair"],
  [/蓝发/g, "blue hair"],
  [/紫发/g, "purple hair"],
  [/棕发/g, "brown hair"],
  [/绿发/g, "green hair"],
  [/橙发/g, "orange hair"],
  [/灰发/g, "grey hair"],
  [/渐变发/g, "gradient hair"],
  [/挑染/g, "streaked hair"],

  // ─── Hair Length ───
  [/超长发/g, "very long hair"],
  [/长发/g, "long hair"],
  [/中长发/g, "medium hair"],
  [/短发/g, "short hair"],
  [/齐肩发/g, "shoulder-length hair"],

  // ─── Eye Colors ───
  [/红色眼睛/g, "red eyes"],
  [/蓝色眼睛/g, "blue eyes"],
  [/绿色眼睛/g, "green eyes"],
  [/金色眼睛/g, "golden eyes"],
  [/紫色眼睛/g, "purple eyes"],
  [/棕色眼睛/g, "brown eyes"],
  [/异色瞳/g, "heterochromia"],
  [/红瞳/g, "red eyes"],
  [/蓝瞳/g, "blue eyes"],
  [/金瞳/g, "golden eyes"],
  [/绿瞳/g, "green eyes"],
  [/紫瞳/g, "purple eyes"],
  [/大眼睛/g, "large eyes"],
  [/半闭眼/g, "half-closed eyes"],
  [/闭眼/g, "closed eyes"],
  [/眯眼/g, "squinting"],
  [/含泪/g, "teary eyes"],
  [/泪眼/g, "teary eyes"],
  [/流泪/g, "crying, tears"],
  [/哭泣/g, "crying"],
  [/红眼眶/g, "tears"],
  [/眼泪/g, "tears"],

  // ─── Expression / Emotion ───
  [/元气满满/g, "energetic"],
  [/灿烂的笑/g, "bright smile"],
  [/甜美的笑/g, "sweet smile"],
  [/温柔的笑/g, "gentle smile"],
  [/腼腆的笑/g, "shy smile"],
  [/邪魅的笑/g, "smirk"],
  [/坏笑/g, "smirk, mischievous"],
  [/得意/g, "smug"],
  [/笑容/g, "smile"],
  [/微笑/g, "smile"],
  [/笑着/g, "smiling"],
  [/大笑/g, "laughing, open mouth"],
  [/开心/g, "happy"],
  [/高兴/g, "happy"],
  [/害羞/g, "shy, blush"],
  [/脸红/g, "blush"],
  [/生气/g, "angry"],
  [/愤怒/g, "angry"],
  [/悲伤/g, "sad"],
  [/难过/g, "sad"],
  [/忧郁/g, "melancholy"],
  [/冷漠/g, "expressionless"],
  [/无表情/g, "expressionless"],
  [/惊讶/g, "surprised"],
  [/吃惊/g, "surprised"],
  [/震惊/g, "shocked"],
  [/思考/g, "thinking"],
  [/沉思/g, "pensive"],
  [/撅嘴/g, "pout"],
  [/嘟嘴/g, "pout"],
  [/傲娇/g, "tsundere, looking away"],
  [/委屈/g, "teary eyes, frown"],
  [/害怕/g, "scared"],
  [/紧张/g, "nervous"],
  [/困/g, "sleepy"],
  [/打哈欠/g, "yawning"],
  [/叹气/g, "sigh"],
  [/认真/g, "serious"],
  [/严肃/g, "serious"],
  [/温柔/g, "gentle"],
  [/性感/g, "seductive"],
  [/挑逗/g, "seductive"],
  [/吐舌头/g, "tongue out"],
  [/眨眼/g, "winking"],
  [/wink/gi, "winking"],

  // ─── Subject / Person ───
  [/一个男孩/g, "1boy"],
  [/一个男生/g, "1boy"],
  [/一个男人/g, "1boy"],
  [/一个女孩/g, "1girl"],
  [/一个女生/g, "1girl"],
  [/一个女人/g, "1girl"],
  [/1个男孩/g, "1boy"],
  [/1个男生/g, "1boy"],
  [/1个男人/g, "1boy"],
  [/1个女孩/g, "1girl"],
  [/1个女生/g, "1girl"],
  [/1个女人/g, "1girl"],
  [/两个女孩/g, "2girls"],
  [/两个男孩/g, "2boys"],
  [/两个人/g, "1boy, 1girl"],
  [/男孩/g, "boy"],
  [/女孩/g, "girl"],
  [/男生/g, "boy"],
  [/女生/g, "girl"],
  [/男人/g, "man"],
  [/女人/g, "woman"],
  [/少年/g, "boy"],
  [/少女/g, "girl"],
  [/美少女/g, "beautiful girl"],
  [/帅哥/g, "handsome boy"],
  [/美女/g, "beautiful girl"],

  // ─── Body / Pose ───
  [/上半身/g, "upper body"],
  [/半身/g, "upper body"],
  [/全身/g, "full body"],
  [/特写/g, "close-up"],
  [/脸部特写/g, "face close-up"],
  [/大头照/g, "portrait, close-up"],
  [/自拍/g, "selfie, looking at viewer, pov"],
  [/正面/g, "facing viewer"],
  [/侧面/g, "from side, profile"],
  [/背面/g, "from behind"],
  [/俯视/g, "from above"],
  [/仰视/g, "from below"],
  [/坐着/g, "sitting"],
  [/站着/g, "standing"],
  [/躺着/g, "lying down"],
  [/蹲着/g, "squatting"],
  [/跑步/g, "running"],
  [/走路/g, "walking"],
  [/跳舞/g, "dancing"],
  [/弯腰/g, "bending over"],
  [/靠墙/g, "leaning against wall"],
  [/趴着/g, "lying on stomach"],
  [/跳跃/g, "jumping"],
  [/拥抱/g, "hug"],
  [/牵手/g, "holding hands"],
  [/叉腰/g, "hands on hips"],
  [/双手合十/g, "hands clasped"],
  [/比耶/g, "peace sign, v"],
  [/比心/g, "heart hands"],
  [/挥手/g, "waving"],
  [/抬头/g, "looking up"],
  [/低头/g, "looking down"],
  [/回头/g, "looking back"],
  [/歪头/g, "head tilt"],
  [/托腮/g, "chin rest, hand on own chin"],
  [/撩头发/g, "hair flip"],
  [/摸头/g, "hand on own head"],
  [/捂脸/g, "covering face"],
  [/伸懒腰/g, "stretching"],
  [/趴在桌上/g, "lying on desk"],
  [/翘二郎腿/g, "crossed legs"],
  [/盘腿/g, "indian style"],
  [/侧躺/g, "lying on side"],

  // ─── Clothing ───
  [/校服/g, "school uniform"],
  [/制服/g, "uniform"],
  [/水手服/g, "sailor uniform"],
  [/西装/g, "suit"],
  [/衬衫/g, "shirt, dress shirt"],
  [/T恤/g, "t-shirt"],
  [/卫衣/g, "hoodie"],
  [/外套/g, "jacket"],
  [/夹克/g, "jacket"],
  [/大衣/g, "coat"],
  [/风衣/g, "trench coat"],
  [/毛衣/g, "sweater"],
  [/针织衫/g, "sweater"],
  [/吊带/g, "camisole"],
  [/背心/g, "tank top"],
  [/旗袍/g, "china dress, qipao"],
  [/和服/g, "kimono"],
  [/浴衣/g, "yukata"],
  [/汉服/g, "hanfu, chinese clothes"],
  [/连衣裙/g, "dress"],
  [/裙子/g, "skirt"],
  [/短裙/g, "miniskirt"],
  [/长裙/g, "long skirt"],
  [/百褶裙/g, "pleated skirt"],
  [/半裙/g, "skirt"],
  [/短裤/g, "shorts"],
  [/牛仔裤/g, "jeans"],
  [/裤子/g, "pants"],
  [/围裙/g, "apron"],
  [/女仆装/g, "maid outfit"],
  [/泳装/g, "swimsuit"],
  [/比基尼/g, "bikini"],
  [/睡衣/g, "pajamas"],
  [/浴袍/g, "bathrobe"],
  [/婚纱/g, "wedding dress"],
  [/晚礼服/g, "evening dress"],
  [/礼服/g, "formal dress"],
  [/运动服/g, "sportswear"],
  [/运动装/g, "sportswear"],
  [/JK/gi, "jk uniform"],
  [/哥特/g, "gothic"],
  [/洛丽塔/g, "lolita fashion"],
  [/lolita/gi, "lolita fashion"],
  [/围巾/g, "scarf"],
  [/帽子/g, "hat"],
  [/鸭舌帽/g, "baseball cap"],
  [/草帽/g, "straw hat"],
  [/贝雷帽/g, "beret"],
  [/头饰/g, "hair ornament"],
  [/发夹/g, "hair clip"],
  [/发带/g, "hair ribbon"],
  [/蝴蝶结/g, "bow"],
  [/丝带/g, "ribbon"],
  [/项链/g, "necklace"],
  [/耳环/g, "earrings"],
  [/手套/g, "gloves"],
  [/眼镜/g, "glasses"],
  [/墨镜/g, "sunglasses"],
  [/口罩/g, "face mask"],
  [/耳机/g, "headphones"],
  [/领带/g, "necktie"],
  [/领结/g, "bowtie"],
  [/丝袜/g, "thighhighs"],
  [/长袜/g, "thighhighs"],
  [/短袜/g, "socks"],
  [/靴子/g, "boots"],
  [/高跟鞋/g, "high heels"],
  [/拖鞋/g, "slippers"],
  [/运动鞋/g, "sneakers"],

  // ─── Accessories / Items ───
  [/手机/g, "holding phone, cellphone"],
  [/手里拿着/g, "holding"],
  [/拿着/g, "holding"],
  [/咖啡杯/g, "coffee cup"],
  [/咖啡/g, "coffee"],
  [/茶杯/g, "teacup"],
  [/奶茶/g, "bubble tea"],
  [/雨伞/g, "umbrella"],
  [/伞/g, "umbrella"],
  [/书/g, "book"],
  [/花/g, "flower"],
  [/玫瑰/g, "rose"],
  [/猫/g, "cat"],
  [/狗/g, "dog"],
  [/包/g, "bag"],
  [/背包/g, "backpack"],
  [/吉他/g, "guitar"],
  [/钢琴/g, "piano"],
  [/麦克风/g, "microphone"],
  [/刀/g, "sword"],
  [/剑/g, "sword"],
  [/枪/g, "gun"],
  [/棒棒糖/g, "lollipop"],
  [/冰淇淋/g, "ice cream"],
  [/蛋糕/g, "cake"],
  [/食物/g, "food"],
  [/午餐/g, "lunch, food"],
  [/早餐/g, "breakfast, food"],
  [/晚餐/g, "dinner, food"],
  [/意大利面/g, "pasta"],

  // ─── Scene / Location ───
  [/教室/g, "classroom"],
  [/学校/g, "school"],
  [/操场/g, "playground, school"],
  [/咖啡馆/g, "cafe"],
  [/餐厅/g, "restaurant"],
  [/厨房/g, "kitchen"],
  [/卧室/g, "bedroom"],
  [/客厅/g, "living room"],
  [/浴室/g, "bathroom"],
  [/阳台/g, "balcony"],
  [/屋顶/g, "rooftop"],
  [/天台/g, "rooftop"],
  [/街道/g, "street"],
  [/街上/g, "street"],
  [/公园/g, "park"],
  [/花园/g, "garden"],
  [/海边/g, "beach, ocean"],
  [/沙滩/g, "beach"],
  [/大海/g, "ocean"],
  [/海/g, "ocean"],
  [/湖边/g, "lake"],
  [/河边/g, "river"],
  [/山上/g, "mountain"],
  [/森林/g, "forest"],
  [/草地/g, "grass, field"],
  [/草原/g, "meadow"],
  [/田野/g, "field"],
  [/图书馆/g, "library"],
  [/书店/g, "bookstore"],
  [/商场/g, "shopping mall"],
  [/超市/g, "supermarket"],
  [/便利店/g, "convenience store"],
  [/游乐园/g, "amusement park"],
  [/地铁/g, "subway, train"],
  [/车站/g, "train station"],
  [/机场/g, "airport"],
  [/医院/g, "hospital"],
  [/办公室/g, "office"],
  [/游泳池/g, "swimming pool, poolside"],
  [/健身房/g, "gym"],
  [/体育馆/g, "stadium"],
  [/电影院/g, "cinema"],
  [/酒吧/g, "bar"],
  [/夜店/g, "nightclub"],
  [/神社/g, "shrine"],
  [/寺庙/g, "temple"],
  [/教堂/g, "church"],
  [/城堡/g, "castle"],
  [/宫殿/g, "palace"],
  [/废墟/g, "ruins"],
  [/废墟中/g, "ruins"],
  [/桌子/g, "table"],
  [/窗边/g, "by window, window"],
  [/窗户/g, "window"],
  [/镜子前/g, "mirror, in front of mirror"],
  [/走廊/g, "hallway, corridor"],
  [/楼梯/g, "stairs"],
  [/电梯/g, "elevator"],
  [/床上/g, "on bed, bed"],
  [/沙发/g, "sofa, couch"],

  // ─── Weather / Time / Lighting ───
  [/阳光明媚/g, "sunny, sunlight"],
  [/阳光/g, "sunlight"],
  [/午后/g, "afternoon, warm lighting"],
  [/傍晚/g, "dusk, sunset"],
  [/黄昏/g, "dusk, golden hour"],
  [/日落/g, "sunset"],
  [/日出/g, "sunrise"],
  [/夜晚/g, "night, dark"],
  [/深夜/g, "night, dark"],
  [/夜空/g, "night sky, starry sky"],
  [/星空/g, "starry sky"],
  [/月光/g, "moonlight"],
  [/月亮/g, "moon"],
  [/下雨/g, "rain"],
  [/雨天/g, "rain"],
  [/雨中/g, "in rain, rain"],
  [/下雪/g, "snow"],
  [/雪天/g, "snow"],
  [/雪中/g, "in snow, snow"],
  [/雪地/g, "snow, snowy ground"],
  [/多云/g, "cloudy"],
  [/晴天/g, "clear sky, sunny"],
  [/雾/g, "fog, mist"],
  [/风/g, "wind, wind blowing"],
  [/樱花/g, "cherry blossoms"],
  [/落叶/g, "falling leaves, autumn"],
  [/秋天/g, "autumn"],
  [/春天/g, "spring"],
  [/夏天/g, "summer"],
  [/冬天/g, "winter"],
  [/逆光/g, "backlighting"],
  [/侧光/g, "side lighting"],
  [/光影/g, "light and shadow"],
  [/柔光/g, "soft lighting"],
  [/暖光/g, "warm lighting"],
  [/冷光/g, "cold lighting"],
  [/氛围感/g, "atmospheric"],
  [/朦胧/g, "hazy, soft focus"],
  [/梦幻/g, "dreamy"],

  // ─── Colors (standalone) ───
  [/粉色/g, "pink"],
  [/红色/g, "red"],
  [/蓝色/g, "blue"],
  [/绿色/g, "green"],
  [/紫色/g, "purple"],
  [/黄色/g, "yellow"],
  [/橙色/g, "orange"],
  [/白色/g, "white"],
  [/黑色/g, "black"],
  [/灰色/g, "grey"],
  [/金色/g, "golden"],
  [/银色/g, "silver"],
  [/棕色/g, "brown"],
  [/米色/g, "beige"],
  [/彩色/g, "colorful"],

  // ─── Misc descriptors ───
  [/好看的/g, "beautiful"],
  [/漂亮的/g, "beautiful"],
  [/可爱的/g, "cute"],
  [/可爱/g, "cute"],
  [/帅气/g, "handsome, cool"],
  [/酷/g, "cool"],
  [/优雅/g, "elegant"],
  [/成熟/g, "mature"],
  [/清纯/g, "innocent"],
  [/妩媚/g, "alluring"],
  [/英俊/g, "handsome"],
  [/简单背景/g, "simple background"],
  [/纯色背景/g, "solid color background"],
  [/白色背景/g, "white background"],
  [/透明背景/g, "white background, simple background"],
  [/模糊背景/g, "blurry background, depth of field"],
  [/景深/g, "depth of field"],
  [/虚化/g, "bokeh"],
  [/照片/g, "photo"],

  // ─── Filler / particles to remove ───
  [/的(?!$)/g, ", "],   // structural 的 → comma (not at end)
  [/，/g, ", "],         // Chinese comma → English comma
  [/、/g, ", "],         // Chinese enumeration comma
  [/。/g, ""],           // Chinese period → remove
  [/！/g, ""],           // Chinese exclamation
  [/？/g, ""],           // Chinese question mark
  [/～/g, ""],           // wave dash
  [/…/g, ""],            // ellipsis
  [/\.\.\./g, ""],       // English ellipsis
  [/在/g, ""],           // structural particle
  [/里/g, ""],           // structural particle
  [/着/g, ""],           // progressive particle
  [/了/g, ""],           // completion particle
  [/我/g, ""],           // "I" (usually irrelevant for image gen)
  [/你/g, ""],           // "you"
  [/他/g, ""],           // "he"
  [/她/g, ""],           // "she"
  [/地/g, ""],           // adverbial particle
];

/**
 * Translate a Chinese image description into English Danbooru-style tags.
 * Falls through to keeping any remaining text that wasn't matched.
 */
function translateChineseToTags(input: string): string {
  // Quick check: if input is already predominantly English/Danbooru tags, skip translation
  const chineseCharCount = (input.match(/[\u4e00-\u9fff]/g) || []).length;
  if (chineseCharCount < 2) return input; // Already English

  let result = input;

  // Apply all mappings in order
  for (const [pattern, replacement] of ZH_TO_TAG) {
    result = result.replace(pattern, replacement);
  }

  // Clean up: normalize commas, remove extra spaces, deduplicate commas
  result = result
    .replace(/\s*,\s*/g, ", ")      // normalize comma spacing
    .replace(/,\s*,/g, ",")         // remove double commas
    .replace(/^\s*,\s*/, "")        // remove leading comma
    .replace(/\s*,\s*$/, "")        // remove trailing comma
    .replace(/\s+/g, " ")           // collapse whitespace
    .trim();

  // Remove any remaining isolated Chinese characters (single chars that weren't matched)
  // But keep sequences of 2+ Chinese chars (might be meaningful terms not in our dict)
  // Actually, keep remaining Chinese as-is — NAI can sometimes handle short Chinese
  
  console.log(`[NovelAI] Prompt translated: "${input}" → "${result}"`);
  return result;
}

/** Compute the actual endpoint URL, honouring the optional CORS proxy. */
function getEndpointUrl(config: NovelAIConfig): string {
  if (config.proxyUrl) {
    // Strip trailing slash from proxy, append the NovelAI path
    const base = config.proxyUrl.replace(/\/+$/, "");
    return `${base}/ai/generate-image`;
  }
  return NOVELAI_DIRECT_URL;
}

/**
 * Single attempt to call NovelAI's image generation endpoint.
 */
async function fetchNovelAI(
  url: string,
  apiKey: string,
  body: any,
): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
}

/**
 * Generate an image using NovelAI API.
 * 
 * @param prompt - The positive prompt (English works best)
 * @param characterPrompt - Optional character appearance tags to prepend
 * @param configOverride - Optional partial config override
 * @returns base64 data URL of the generated image, or null on failure
 */
export async function generateImage(
  prompt: string,
  characterPrompt?: string,
  configOverride?: Partial<NovelAIConfig>
): Promise<{ imageUrl: string; error?: undefined } | { imageUrl?: undefined; error: string }> {
  const config = { ...loadNovelAIConfig(), ...configOverride };

  if (!config.apiKey) {
    return { error: "NovelAI API Key 未设置" };
  }

  // Build final prompt
  // Priority: scene description (highest) → character appearance → global style/quality (lowest)
  // NAI weight syntax: {tag} = 1.05x, {{tag}} = 1.1x, [tag] = 0.95x, [[tag]] = 0.9x, [[[tag]]] = 0.857x
  //
  // The key insight: the scene prompt (what's actually happening) must dominate.
  // Style/quality tags from settings are just "art style" and should be heavily de-weighted
  // so they don't overpower scene-specific content.
  const parts: string[] = [];

  // 1. Scene description — the core content — gets BOOSTED with {} for emphasis
  // Translate Chinese scene description to English Danbooru tags
  const translatedScene = translateChineseToTags(prompt.trim());
  if (translatedScene) {
    // Boost scene tags to ensure they dominate over style tags
    const sceneTags = translatedScene.split(",").map(t => t.trim()).filter(Boolean);
    // Only boost short prompts — if AI already wrote detailed tags, keep as-is
    if (sceneTags.length <= 6) {
      parts.push(sceneTags.map(t => `{${t}}`).join(", "));
    } else {
      parts.push(translatedScene);
    }
  }

  // 2. Character appearance — important but secondary to the scene
  if (characterPrompt) parts.push(characterPrompt.trim());

  // 3. Global style/quality tags from settings — HEAVILY de-weighted (0.857x each via triple brackets)
  // These are purely "art style" and must NOT overshadow the actual scene content
  if (config.positivePrompt) {
    const styleTags = config.positivePrompt.trim().split(",").map(t => t.trim()).filter(Boolean);
    parts.push(styleTags.map(t => `[[[${t}]]]`).join(", "));
  }
  const finalPrompt = parts.join(", ");

  // Parse resolution
  const resDef = NOVELAI_RESOLUTIONS.find(r => r.id === config.resolution) 
    || NOVELAI_RESOLUTIONS[1]; // default 512x768

  const seed = config.seed === -1
    ? Math.floor(Math.random() * 4294967295)
    : config.seed;

  // Pick the correct body builder based on model family
  const body = isV4Model(config.model)
    ? buildV4Body(finalPrompt, config, resDef, seed)
    : buildV3Body(finalPrompt, config, resDef, seed);

  const endpointUrl = getEndpointUrl(config);
  console.log(`[NovelAI] Generating with ${isV4Model(config.model) ? 'V4' : 'V3'} model="${config.model}" res=${resDef.w}x${resDef.h} sampler=${body.parameters.sampler} seed=${seed} url=${endpointUrl}`);

  // Retry logic: up to 3 attempts with exponential backoff for transient network errors
  const MAX_RETRIES = 3;
  let lastError: any = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetchNovelAI(endpointUrl, config.apiKey, body);

      if (!response.ok) {
        const errText = await response.text().catch(() => "Unknown error");
        if (response.status === 401) {
          return { error: "NovelAI API Key 无效或已过期" };
        }
        if (response.status === 402) {
          return { error: "NovelAI 订阅已过期或 Anlas 不足" };
        }
        if (response.status === 429) {
          // Rate limited — worth retrying after a delay
          if (attempt < MAX_RETRIES) {
            const delay = 3000 * attempt; // 3s, 6s
            console.warn(`[NovelAI] Rate limited (429), retrying in ${delay}ms (attempt ${attempt}/${MAX_RETRIES})`);
            await new Promise(r => setTimeout(r, delay));
            continue;
          }
          return { error: "请求过于频繁，请稍后重试" };
        }
        if (response.status === 500) {
          const modelLabel = isV4Model(config.model) ? "V4" : "V3";
          console.error(`[NovelAI] 500 error with ${modelLabel} model "${config.model}". Request body:`, JSON.stringify(body, null, 2));
          return { error: `NovelAI 服务器内部错误 (500, ${modelLabel})。可能是参数不兼容，请尝试切换模型或调整分辨率。详情: ${errText.substring(0, 150)}` };
        }
        return { error: `NovelAI API 错误 (${response.status}): ${errText.substring(0, 100)}` };
      }

      // Response is a zip file
      const zipData = await response.arrayBuffer();
      const zip = await JSZip.loadAsync(zipData);

      // Find the first PNG file in the zip
      const imageFiles = Object.keys(zip.files).filter(
        name => name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".webp")
      );

      if (imageFiles.length === 0) {
        return { error: "NovelAI 返回的数据中没有找到图片" };
      }

      const imageFile = zip.files[imageFiles[0]];
      const imageBlob = await imageFile.async("blob");

      // Convert to base64 data URL
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          resolve({ imageUrl: reader.result as string });
        };
        reader.onerror = () => {
          resolve({ error: "图片转换失败" });
        };
        reader.readAsDataURL(imageBlob);
      });
    } catch (err: any) {
      lastError = err;
      if (err.name === "AbortError") {
        return { error: "请求超时" };
      }
      // Network errors (Failed to fetch, CORS, etc.) — retry with backoff
      if (attempt < MAX_RETRIES) {
        const delay = 2000 * attempt; // 2s, 4s
        console.warn(`[NovelAI] Network error (attempt ${attempt}/${MAX_RETRIES}): ${err.message}. Retrying in ${delay}ms...`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
    }
  }

  // All retries exhausted
  const errMsg = lastError?.message || "Unknown";
  const hint = !config.proxyUrl
    ? "。如果持续出现此错误，请在设置中配置 CORS 代理地址"
    : "";
  return { error: `网络错误: ${errMsg}${hint}` };
}