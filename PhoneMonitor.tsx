import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { ChevronLeft, Smartphone, Wifi, Battery, BatteryCharging, Lock, Unlock, MapPin, ChevronRight, Signal, Loader2, Phone, PhoneIncoming, PhoneOutgoing, CreditCard, Eye, Zap, Clock, RefreshCw } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Cell } from "recharts";
import { ImageWithFallback } from "./figma/ImageWithFallback";
import { ScheduleItem } from "./types";
import { getActiveConfig, apiFetch, normalizeBaseUrl, waitForRateSlot } from "./safeStorage";

// ==================== Persona Trait Parser ====================

interface PersonaTraits {
  archetype: "student" | "office" | "creative" | "homebody" | "nightowl" | "athlete" | "gamer" | "generic";
  isRich: boolean;
  prefersApple: boolean;
  prefersAndroid: boolean;
  isNightOwl: boolean;
  isEarlyBird: boolean;
  locationHints: string[];
  gender: string;
  city: string;
  interests: string[];    // extracted hobby/interest keywords for richer generation
  socialCircle: string[]; // inferred contact names from description
}

function parsePersonaTraits(desc: string, gender?: string, city?: string): PersonaTraits {
  const d = (desc || "").toLowerCase();
  const raw = desc || "";
  
  let archetype: PersonaTraits["archetype"] = "generic";
  if (/学生|大学|高中|校园|学校|school|university|college|campus/.test(d)) archetype = "student";
  else if (/上班|公司|办公|白领|OL|office|corporate|manager|CEO|boss|工作/.test(d)) archetype = "office";
  else if (/画|设计|艺术|摄影|音乐|作家|创作|artist|designer|photographer|musician|writer/.test(d)) archetype = "creative";
  else if (/宅|otaku|neet|家里蹲|社恐|introvert|hikikomori/.test(d)) archetype = "homebody";
  else if (/夜猫|熬夜|失眠|insomnia|night.*owl|夜晚/.test(d)) archetype = "nightowl";
  else if (/运动|健身|跑步|游泳|athlete|sport|gym|fitness|basketball|soccer|football/.test(d)) archetype = "athlete";
  else if (/游戏|电竞|gamer|gaming|play.*game/.test(d)) archetype = "gamer";
  
  const isRich = /富|有钱|豪|奢|luxury|rich|wealthy|mansion|别墅|跑车/.test(d);
  const prefersApple = /iPhone|苹果|Apple|MacBook|iPad|AirPods/.test(raw);
  const prefersAndroid = /华为|小米|OPPO|vivo|三星|Samsung|安卓|Android|Pixel/.test(raw);
  const isNightOwl = archetype === "nightowl" || archetype === "gamer" || /夜猫|熬夜|夜晚|insomnia/.test(d);
  const isEarlyBird = /早起|晨跑|morning.*person|早操/.test(d);

  const locationHints: string[] = [];
  if (archetype === "student") locationHints.push("学校", "图书馆", "食堂", "宿舍", "教室");
  else if (archetype === "office") locationHints.push("公司", "写字楼", "会议室", "便利店");
  else if (archetype === "creative") locationHints.push("工作室", "咖啡馆", "画廊", "书店");
  else if (archetype === "homebody" || archetype === "gamer") locationHints.push("家中");
  else if (archetype === "athlete") locationHints.push("健身房", "操场", "公园", "游泳馆");
  else locationHints.push("家中", "公司", "商场");

  if (/咖啡|coffee|café/.test(d)) locationHints.push("咖啡馆");
  if (/酒吧|bar|pub|夜店/.test(d)) locationHints.push("酒吧");
  if (/医院|hospital|doctor|护士|nurse/.test(d)) locationHints.push("医院");
  if (/厨|烹饪|cooking|baking|烘焙/.test(d)) locationHints.push("厨房", "超市");
  if (/旅行|旅游|travel/.test(d)) locationHints.push("机场", "车站", "景点");
  if (city) locationHints.push(city);

  // Extract specific interests/hobbies for richer data generation
  const interests: string[] = [];
  if (/猫|cat|喵/.test(d)) interests.push("猫");
  if (/狗|dog|汪/.test(d)) interests.push("狗");
  if (/读书|阅读|小说|book|reading|文学/.test(d)) interests.push("阅读");
  if (/做饭|厨|cooking|烹饪|烘焙|baking/.test(d)) interests.push("烹饪");
  if (/追星|偶像|idol|饭圈|粉丝/.test(d)) interests.push("追星");
  if (/二次元|动漫|漫画|anime|manga/.test(d)) interests.push("动漫");
  if (/音乐|乐器|吉他|钢琴|唱歌|music|guitar|piano|sing/.test(d)) interests.push("音乐");
  if (/摄影|photography|拍照/.test(d)) interests.push("摄影");
  if (/旅行|旅游|travel/.test(d)) interests.push("旅行");
  if (/美食|吃货|food|美味/.test(d)) interests.push("美食");
  if (/时尚|穿搭|fashion|化妆|美妆|makeup/.test(d)) interests.push("时尚");
  if (/编程|程序|code|coding|开发|developer/.test(d)) interests.push("编程");
  if (/投资|股票|基金|理财|crypto|炒股/.test(d)) interests.push("投资理财");
  if (/电影|电视|追剧|drama|movie|film/.test(d)) interests.push("影视");

  // Infer social circle from description keywords
  const socialCircle: string[] = [];
  if (/妹妹|姐姐|弟弟|哥哥|siblings?/.test(d)) socialCircle.push("家人");
  if (/闺蜜|好友|best.*friend/.test(d)) socialCircle.push("闺蜜");
  if (/男友|女友|恋人|对象|boyfriend|girlfriend|partner/.test(d)) socialCircle.push("恋人");
  if (/前任|ex/.test(d)) socialCircle.push("前任");
  if (/老板|上司|boss/.test(d)) socialCircle.push("老板");

  return {
    archetype,
    isRich,
    prefersApple,
    prefersAndroid,
    isNightOwl,
    isEarlyBird,
    locationHints: [...new Set(locationHints)],
    gender: gender || "other",
    city: city || "",
    interests,
    socialCircle,
  };
}

// ==================== App Icon Colors (no emoji) ====================

const APP_ICON_COLORS: Record<string, string> = {
  "微信": "#07C160", "QQ": "#12B7F5", "抖音": "#161823", "支付宝": "#1677FF",
  "淘宝": "#FF5000", "哔哩哔哩": "#FB7299", "小红书": "#FE2C55", "美团": "#FFC107",
  "知乎": "#0066FF", "网易云音乐": "#EC4141", "微博": "#E6162D", "高德地图": "#3398DB",
  "京东": "#C4161C", "钉钉": "#3296FA", "飞书": "#3370FF", "WPS Office": "#D83B01",
  "百度网盘": "#06A7FF", "王者荣耀": "#B8860B", "原神": "#4A6FB5", "和平精英": "#C49000",
  "Steam": "#1B2838", "Pinterest": "#E60023", "Instagram": "#E4405F", "Procreate": "#1A1A2E",
  "Figma": "#A259FF", "Keep": "#35D07F", "Apple Health": "#FF2D55", "美团外卖": "#FFC107",
  "饿了么": "#009FE8", "豆瓣": "#007722", "Discord": "#5865F2", "虎牙直播": "#F5A623",
  "超星学习通": "#3B82F6", "咕咚": "#FF6600", "薄荷健康": "#00C853", "即刻": "#FFE411",
  "Twitter/X": "#1D1D1F", "Safari": "#006CFF", "相册": "#1A1A2E", "设置": "#8E8E93",
  "地图": "#34C759", "备忘录": "#FFCC02", "相机": "#555555", "日历": "#FF3B30",
  "邮件": "#147EFB", "电话": "#34C759", "信息": "#34C759", "时钟": "#1A1A2E",
};

function getAppColor(name: string): string {
  if (APP_ICON_COLORS[name]) return APP_ICON_COLORS[name];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  const palette = ["#6366F1","#8B5CF6","#EC4899","#F43F5E","#14B8A6","#F59E0B","#3B82F6","#10B981","#0EA5E9","#D946EF"];
  return palette[Math.abs(hash) % palette.length];
}

function AppIcon({ name, size = 28 }: { name: string; size?: number }) {
  const color = getAppColor(name);
  const char = name.charAt(0);
  const lightBgs = ["#FFC107", "#FFE411", "#C49000", "#FFCC02"];
  const textColor = lightBgs.includes(color) ? "#333" : "#fff";
  return (
    <div
      className="shrink-0 flex items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.22,
        background: color,
        color: textColor,
        fontSize: size * 0.43,
        fontWeight: 500,
        lineHeight: 1,
      }}
    >
      {char}
    </div>
  );
}

// ==================== Rich Event / Activity Types ====================

interface PhoneEvent {
  time: string;
  type: "lock" | "unlock" | "call_in" | "call_out" | "charge_start" | "charge_end" | "app_open" | "payment" | "monitor_user";
  detail?: string;
  duration?: number;
  amount?: number;
  battery?: number;
}

interface AppUsageItem {
  name: string;
  icon: string;
  minutes: number;
}

interface CallRecord {
  time: string;
  contact: string;
  duration: number;
  type: "in" | "out";
}

interface SpendingItem {
  time: string;
  description: string;
  amount: number;
}

interface ChargingRecord {
  time: string;
  battery: number;
  type: "start" | "end";
}

interface DayData {
  hourlyUsage: { hour: number; minutes: number; label: string }[];
  totalHours: number;
  totalMins: number;
  totalMinutes: number;
  unlockCount: number;
  events: PhoneEvent[];
  wifiName: string;
  phoneModel: string;
  isCharging: boolean;
  distanceStr: string;
  isNear: boolean;
  locationName: string;
  stayHours: number;
  stayMins: number;
  lastUnlockMins: number;
  wifiConnectTime: string;
  mobileDataTime: string;
  // Rich activity data
  callRecords: CallRecord[];
  callTotalMinutes: number;
  appUsage: AppUsageItem[];
  spending: SpendingItem[];
  spendingTotal: number;
  monitorUserCount: number;
  chargingRecords: ChargingRecord[];
  currentBattery: number;
}

// ==================== Seeded Random ====================

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s & 0x7fffffff) / 0x7fffffff;
  };
}

// ==================== Persona-Specific App & Contact Pools ====================

function getAppsForPersona(traits: PersonaTraits): { name: string; icon: string; weight: number }[] {
  const common = [
    { name: "微信", icon: "💬", weight: 5 },
    { name: "抖音", icon: "🎵", weight: 3 },
    { name: "支付宝", icon: "💰", weight: 1 },
  ];
  let archApps: { name: string; icon: string; weight: number }[];
  switch (traits.archetype) {
    case "student":
      archApps = [
        { name: "QQ", icon: "🐧", weight: 4 },
        { name: "哔哩哔哩", icon: "📺", weight: 4 },
        { name: "知乎", icon: "💡", weight: 2 },
        { name: "网易云音乐", icon: "🎶", weight: 3 },
        { name: "小红书", icon: "📕", weight: 2 },
        { name: "WPS Office", icon: "📄", weight: 1 },
        { name: "超星学习通", icon: "📖", weight: 1 },
        { name: "百度网盘", icon: "☁️", weight: 1 },
      ];
      break;
    case "office":
      archApps = [
        { name: "钉钉", icon: "📌", weight: 4 },
        { name: "飞书", icon: "🕊️", weight: 3 },
        { name: "淘宝", icon: "🛒", weight: 2 },
        { name: "美团", icon: "🍱", weight: 2 },
        { name: "微博", icon: "📰", weight: 2 },
        { name: "高德地图", icon: "🗺️", weight: 1 },
        { name: "滴滴出行", icon: "🚗", weight: 1 },
        { name: "WPS Office", icon: "📄", weight: 2 },
      ];
      break;
    case "creative":
      archApps = [
        { name: "小红书", icon: "📕", weight: 4 },
        { name: "Pinterest", icon: "📌", weight: 3 },
        { name: "网易云音乐", icon: "🎶", weight: 3 },
        { name: "Instagram", icon: "📷", weight: 3 },
        { name: "Procreate", icon: "🎨", weight: 2 },
        { name: "哔哩哔哩", icon: "📺", weight: 2 },
        { name: "微博", icon: "📰", weight: 1 },
        { name: "Figma", icon: "🖼️", weight: 1 },
      ];
      break;
    case "gamer":
      archApps = [
        { name: "王者荣耀", icon: "👑", weight: 5 },
        { name: "原神", icon: "🌟", weight: 4 },
        { name: "和平精英", icon: "🔫", weight: 3 },
        { name: "哔哩哔哩", icon: "📺", weight: 3 },
        { name: "Steam", icon: "🎮", weight: 2 },
        { name: "QQ", icon: "🐧", weight: 2 },
        { name: "Discord", icon: "🎙️", weight: 1 },
        { name: "虎牙直播", icon: "📡", weight: 1 },
      ];
      break;
    case "homebody":
      archApps = [
        { name: "哔哩哔哩", icon: "📺", weight: 5 },
        { name: "美团外卖", icon: "🍔", weight: 3 },
        { name: "淘宝", icon: "🛒", weight: 3 },
        { name: "小红书", icon: "📕", weight: 2 },
        { name: "网易云音乐", icon: "🎶", weight: 2 },
        { name: "豆瓣", icon: "🎬", weight: 2 },
        { name: "饿了么", icon: "🥡", weight: 2 },
        { name: "京东", icon: "📦", weight: 1 },
      ];
      break;
    case "athlete":
      archApps = [
        { name: "Keep", icon: "💪", weight: 5 },
        { name: "Apple Health", icon: "❤️", weight: 3 },
        { name: "美团", icon: "🍱", weight: 2 },
        { name: "小红书", icon: "📕", weight: 2 },
        { name: "网易云音乐", icon: "🎶", weight: 3 },
        { name: "咕咚", icon: "🏃", weight: 2 },
        { name: "高德地图", icon: "🗺️", weight: 1 },
        { name: "薄荷健康", icon: "🥗", weight: 1 },
      ];
      break;
    case "nightowl":
      archApps = [
        { name: "微博", icon: "📰", weight: 4 },
        { name: "哔哩哔哩", icon: "📺", weight: 4 },
        { name: "网易云音乐", icon: "🎶", weight: 3 },
        { name: "小红书", icon: "📕", weight: 2 },
        { name: "豆瓣", icon: "🎬", weight: 2 },
        { name: "QQ", icon: "🐧", weight: 2 },
        { name: "即刻", icon: "⚡", weight: 1 },
        { name: "Twitter/X", icon: "🐦", weight: 1 },
      ];
      break;
    default:
      archApps = [
        { name: "淘宝", icon: "🛒", weight: 3 },
        { name: "美团", icon: "🍱", weight: 2 },
        { name: "微博", icon: "📰", weight: 2 },
        { name: "哔哩哔哩", icon: "📺", weight: 2 },
        { name: "小红书", icon: "📕", weight: 2 },
        { name: "高德地图", icon: "🗺️", weight: 1 },
        { name: "京东", icon: "📦", weight: 1 },
        { name: "网易云音乐", icon: "🎶", weight: 1 },
      ];
  }

  // Augment with interest-specific apps from persona description
  const result = [...common, ...archApps];
  const interestApps: Record<string, { name: string; icon: string; weight: number }[]> = {
    "猫": [{ name: "小红书", icon: "📕", weight: 3 }],
    "狗": [{ name: "小红书", icon: "📕", weight: 3 }],
    "阅读": [{ name: "微信读书", icon: "📖", weight: 4 }, { name: "豆瓣", icon: "🎬", weight: 2 }],
    "烹饪": [{ name: "下厨房", icon: "🍳", weight: 3 }, { name: "美团", icon: "🍱", weight: 2 }],
    "追星": [{ name: "微博", icon: "📰", weight: 5 }, { name: "哔哩哔哩", icon: "📺", weight: 3 }],
    "动漫": [{ name: "哔哩哔哩", icon: "📺", weight: 5 }, { name: "QQ", icon: "🐧", weight: 2 }],
    "音乐": [{ name: "网易云音乐", icon: "🎶", weight: 4 }, { name: "QQ音乐", icon: "🎵", weight: 2 }],
    "摄影": [{ name: "VSCO", icon: "📷", weight: 3 }, { name: "Instagram", icon: "📷", weight: 2 }],
    "旅行": [{ name: "携程", icon: "✈️", weight: 3 }, { name: "高德地图", icon: "🗺️", weight: 2 }, { name: "大众点评", icon: "⭐", weight: 2 }],
    "美食": [{ name: "大众点评", icon: "⭐", weight: 3 }, { name: "美团", icon: "🍱", weight: 3 }],
    "时尚": [{ name: "小红书", icon: "📕", weight: 4 }, { name: "淘宝", icon: "🛒", weight: 3 }, { name: "得物", icon: "👟", weight: 2 }],
    "编程": [{ name: "GitHub", icon: "💻", weight: 3 }, { name: "知乎", icon: "💡", weight: 2 }],
    "投资理财": [{ name: "同花顺", icon: "📈", weight: 4 }, { name: "支付宝", icon: "💰", weight: 3 }],
    "影视": [{ name: "爱奇艺", icon: "🎬", weight: 3 }, { name: "豆瓣", icon: "🎬", weight: 2 }, { name: "哔哩哔哩", icon: "📺", weight: 2 }],
  };
  const existingNames = new Set(result.map(a => a.name));
  for (const interest of traits.interests) {
    const apps = interestApps[interest];
    if (apps) {
      for (const app of apps) {
        if (!existingNames.has(app.name)) {
          result.push(app);
          existingNames.add(app.name);
        }
      }
    }
  }
  return result;
}

function getContactsForPersona(traits: PersonaTraits, personaName: string): string[] {
  const base = ["妈妈", "爸爸"];
  // Add inferred social circle contacts from persona description
  const extra = traits.socialCircle.slice();
  let archContacts: string[];
  switch (traits.archetype) {
    case "student":
      archContacts = ["室友", "同学小李", "班长", "老师", "学姐", "社团朋友"];
      break;
    case "office":
      archContacts = ["同事小王", "领导", "客户张总", "行政部", "快递员", "物业"];
      break;
    case "creative":
      archContacts = ["甲方", "合作伙伴", "经纪人", "工作室助理", "画廊老板"];
      break;
    case "gamer":
      archContacts = ["队友", "游戏好友", "开黑群友", "网友", "代练"];
      break;
    case "homebody":
      archContacts = ["外卖小哥", "快递员", "房东", "网友", "客服"];
      break;
    case "athlete":
      archContacts = ["教练", "队友", "训练伙伴", "营养师", "物理治疗师"];
      break;
    case "nightowl":
      archContacts = ["夜班朋友", "便利店", "网友", "外卖小哥"];
      break;
    default:
      archContacts = ["朋友", "同事", "快递员", "客服"];
  }
  return [...new Set([...base, ...extra, ...archContacts])];
}

function getSpendingForPersona(traits: PersonaTraits, rand: () => number): SpendingItem[] {
  const items: SpendingItem[] = [];
  const count = Math.floor(rand() * 4) + 1;
  
  const pools: Record<string, { desc: string; min: number; max: number }[]> = {
    student: [
      { desc: "食堂午餐", min: 8, max: 18 },
      { desc: "奶茶", min: 10, max: 25 },
      { desc: "文具", min: 5, max: 30 },
      { desc: "网课资料", min: 10, max: 50 },
      { desc: "零食", min: 5, max: 20 },
      { desc: "打印费", min: 2, max: 10 },
    ],
    office: [
      { desc: "咖啡", min: 15, max: 40 },
      { desc: "午餐外卖", min: 20, max: 50 },
      { desc: "打车", min: 15, max: 60 },
      { desc: "下午茶", min: 10, max: 30 },
      { desc: "超市购物", min: 30, max: 150 },
      { desc: "团建费用", min: 50, max: 200 },
    ],
    creative: [
      { desc: "咖啡", min: 25, max: 50 },
      { desc: "画材", min: 30, max: 200 },
      { desc: "参考书", min: 30, max: 80 },
      { desc: "素材订阅", min: 20, max: 100 },
      { desc: "展览门票", min: 50, max: 150 },
    ],
    gamer: [
      { desc: "游戏充值", min: 30, max: 648 },
      { desc: "外卖", min: 20, max: 50 },
      { desc: "零食饮料", min: 10, max: 40 },
      { desc: "会员续费", min: 15, max: 30 },
      { desc: "游戏皮肤", min: 60, max: 300 },
    ],
    homebody: [
      { desc: "外卖午餐", min: 20, max: 45 },
      { desc: "外卖晚餐", min: 25, max: 55 },
      { desc: "网购", min: 20, max: 200 },
      { desc: "视频会员", min: 15, max: 30 },
      { desc: "零食", min: 10, max: 40 },
    ],
    athlete: [
      { desc: "蛋白粉", min: 50, max: 200 },
      { desc: "运动饮料", min: 8, max: 20 },
      { desc: "健身餐", min: 30, max: 60 },
      { desc: "运动装备", min: 50, max: 300 },
      { desc: "场馆费", min: 30, max: 80 },
    ],
    nightowl: [
      { desc: "宵夜", min: 15, max: 40 },
      { desc: "便利店", min: 10, max: 30 },
      { desc: "咖啡", min: 15, max: 35 },
      { desc: "夜间打车", min: 20, max: 50 },
    ],
    generic: [
      { desc: "午餐", min: 15, max: 40 },
      { desc: "交通", min: 5, max: 30 },
      { desc: "零食饮料", min: 5, max: 25 },
      { desc: "日用品", min: 10, max: 50 },
    ],
  };

  // Add interest-specific spending items
  const interestSpending: Record<string, { desc: string; min: number; max: number }[]> = {
    "猫": [{ desc: "猫粮", min: 30, max: 100 }, { desc: "猫罐头", min: 15, max: 40 }],
    "狗": [{ desc: "狗粮", min: 40, max: 120 }, { desc: "宠物用品", min: 20, max: 80 }],
    "烹饪": [{ desc: "食材采购", min: 30, max: 100 }, { desc: "调料", min: 10, max: 30 }],
    "追星": [{ desc: "专辑/周边", min: 50, max: 300 }, { desc: "打投", min: 20, max: 100 }],
    "摄影": [{ desc: "冲印照片", min: 15, max: 50 }, { desc: "滤镜订阅", min: 12, max: 25 }],
    "时尚": [{ desc: "护肤品", min: 50, max: 200 }, { desc: "衣服", min: 100, max: 500 }],
    "阅读": [{ desc: "电子书", min: 10, max: 40 }, { desc: "读书会员", min: 15, max: 25 }],
    "影视": [{ desc: "电影票", min: 30, max: 60 }, { desc: "视频会员", min: 15, max: 30 }],
  };
  const basePool = [...(pools[traits.archetype] || pools.generic)];
  for (const interest of traits.interests) {
    const extra = interestSpending[interest];
    if (extra) basePool.push(...extra);
  }
  const pool = basePool;
  const used = new Set<number>();
  
  for (let i = 0; i < count && i < pool.length; i++) {
    let idx: number;
    do { idx = Math.floor(rand() * pool.length); } while (used.has(idx) && used.size < pool.length);
    used.add(idx);
    const item = pool[idx];
    const h = Math.floor(rand() * 18 + 6);
    const m = Math.floor(rand() * 60);
    const amount = +(item.min + rand() * (item.max - item.min)).toFixed(2);
    items.push({
      time: `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`,
      description: item.desc,
      amount: +amount.toFixed(2),
    });
  }
  
  // Rich characters spend more
  if (traits.isRich && items.length > 0) {
    items.forEach(it => it.amount = +(it.amount * (1.5 + rand())).toFixed(2));
  }
  
  items.sort((a, b) => a.time.localeCompare(b.time));
  return items;
}

// ==================== Persona-Aware Data Generation (Fallback) ====================

function generateDayData(dateStr: string, personaName: string, traits: PersonaTraits, sessionSeed = 0): DayData {
  // Hash the full persona name (not just length) for better per-persona variation
  let nameHash = 0;
  for (let i = 0; i < personaName.length; i++) {
    nameHash = personaName.charCodeAt(i) + ((nameHash << 5) - nameHash);
  }
  const dateHash = dateStr.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  const seed = dateHash * 137 + Math.abs(nameHash) * 31 + sessionSeed * 7919;
  const rand = seededRandom(seed);

  // Screen time patterns based on archetype
  const hourlyUsage = Array.from({ length: 24 }, (_, h) => {
    let base = 0;
    const r = rand();
    
    switch (traits.archetype) {
      case "student":
        if (h >= 0 && h < 7) base = r < 0.1 ? Math.floor(rand() * 10) : 0;
        else if (h >= 7 && h < 8) base = Math.floor(rand() * 25 + 10);
        else if (h >= 8 && h < 12) base = Math.floor(rand() * 15 + 3);
        else if (h >= 12 && h < 14) base = Math.floor(rand() * 50 + 20);
        else if (h >= 14 && h < 17) base = Math.floor(rand() * 15 + 3);
        else if (h >= 17 && h < 18) base = Math.floor(rand() * 30 + 15);
        else if (h >= 18 && h < 23) base = Math.floor(rand() * 55 + 25);
        else base = Math.floor(rand() * 30 + 10);
        break;
      case "office":
        if (h >= 0 && h < 7) base = r < 0.05 ? Math.floor(rand() * 8) : 0;
        else if (h >= 7 && h < 9) base = Math.floor(rand() * 35 + 15);
        else if (h >= 9 && h < 12) base = Math.floor(rand() * 25 + 8);
        else if (h >= 12 && h < 13) base = Math.floor(rand() * 50 + 25);
        else if (h >= 13 && h < 18) base = Math.floor(rand() * 25 + 8);
        else if (h >= 18 && h < 19) base = Math.floor(rand() * 40 + 20);
        else if (h >= 19 && h < 23) base = Math.floor(rand() * 50 + 20);
        else base = Math.floor(rand() * 15 + 5);
        break;
      case "nightowl":
      case "gamer":
        if (h >= 0 && h < 4) base = Math.floor(rand() * 55 + 30);
        else if (h >= 4 && h < 11) base = r < 0.1 ? Math.floor(rand() * 10) : 0;
        else if (h >= 11 && h < 14) base = Math.floor(rand() * 35 + 15);
        else if (h >= 14 && h < 19) base = Math.floor(rand() * 45 + 20);
        else base = Math.floor(rand() * 55 + 30);
        break;
      case "homebody":
        if (h >= 0 && h < 3) base = Math.floor(rand() * 40 + 15);
        else if (h >= 3 && h < 10) base = r < 0.1 ? Math.floor(rand() * 10) : 0;
        else base = Math.floor(rand() * 50 + 20);
        break;
      case "athlete":
        if (h >= 0 && h < 6) base = 0;
        else if (h >= 6 && h < 7) base = Math.floor(rand() * 20 + 10);
        else if (h >= 7 && h < 9) base = Math.floor(rand() * 10);
        else if (h >= 9 && h < 12) base = Math.floor(rand() * 30 + 10);
        else if (h >= 12 && h < 14) base = Math.floor(rand() * 40 + 20);
        else if (h >= 14 && h < 17) base = Math.floor(rand() * 10);
        else if (h >= 17 && h < 22) base = Math.floor(rand() * 40 + 15);
        else base = Math.floor(rand() * 10);
        break;
      case "creative":
        if (h >= 0 && h < 2) base = Math.floor(rand() * 30 + 10);
        else if (h >= 2 && h < 9) base = r < 0.1 ? Math.floor(rand() * 10) : 0;
        else if (h >= 9 && h < 12) base = Math.floor(rand() * 20 + 5);
        else if (h >= 12 && h < 14) base = Math.floor(rand() * 50 + 25);
        else if (h >= 14 && h < 18) base = Math.floor(rand() * 25 + 10);
        else base = Math.floor(rand() * 50 + 20);
        break;
      default:
        if (h >= 0 && h < 6) base = r < 0.15 ? Math.floor(rand() * 15) : 0;
        else if (h >= 6 && h < 8) base = Math.floor(rand() * 30 + 5);
        else if (h >= 8 && h < 12) base = Math.floor(rand() * 45 + 10);
        else if (h >= 12 && h < 14) base = Math.floor(rand() * 50 + 15);
        else if (h >= 14 && h < 18) base = Math.floor(rand() * 40 + 10);
        else if (h >= 18 && h < 22) base = Math.floor(rand() * 55 + 20);
        else base = Math.floor(rand() * 25 + 5);
    }
    return { hour: h, minutes: Math.min(base, 60), label: `${h.toString().padStart(2, "0")}:00` };
  });

  const totalMinutes = hourlyUsage.reduce((s, h) => s + h.minutes, 0);
  const totalHours = Math.floor(totalMinutes / 60);
  const totalMins = totalMinutes % 60;

  let unlockBase = 25;
  if (traits.archetype === "gamer" || traits.archetype === "homebody") unlockBase = 15;
  else if (traits.archetype === "student") unlockBase = 35;
  else if (traits.archetype === "office") unlockBase = 30;
  else if (traits.archetype === "athlete") unlockBase = 18;
  const unlockCount = Math.floor(rand() * 20 + unlockBase);

  // --- Rich events ---
  const events: PhoneEvent[] = [];
  const contacts = getContactsForPersona(traits, personaName);

  // Lock/unlock events
  for (let i = 0; i < unlockCount && i < 30; i++) {
    const h = Math.floor(rand() * 24);
    const m = Math.floor(rand() * 60);
    events.push({ time: `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`, type: "unlock" });
    const lockM = m + Math.floor(rand() * 20 + 1);
    events.push({ time: `${(Math.floor((h * 60 + lockM) / 60) % 24).toString().padStart(2, "0")}:${(lockM % 60).toString().padStart(2, "0")}`, type: "lock" });
  }

  // Call records
  const callCount = Math.floor(rand() * 5) + 1;
  const callRecords: CallRecord[] = [];
  for (let i = 0; i < callCount; i++) {
    const h = Math.floor(rand() * 16 + 7);
    const m = Math.floor(rand() * 60);
    const dur = Math.floor(rand() * 15 + 1);
    const ct = contacts[Math.floor(rand() * contacts.length)];
    const isIn = rand() > 0.5;
    callRecords.push({
      time: `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`,
      contact: ct,
      duration: dur,
      type: isIn ? "in" : "out",
    });
    events.push({
      time: `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`,
      type: isIn ? "call_in" : "call_out",
      detail: ct,
      duration: dur,
    });
  }
  callRecords.sort((a, b) => a.time.localeCompare(b.time));
  const callTotalMinutes = callRecords.reduce((s, r) => s + r.duration, 0);

  // App usage
  const appPool = getAppsForPersona(traits);
  const appUsage: AppUsageItem[] = [];
  const usedAppIdxs = new Set<number>();
  const appCount = Math.min(Math.floor(rand() * 3 + 5), appPool.length);
  for (let i = 0; i < appCount; i++) {
    let idx: number;
    do { idx = Math.floor(rand() * appPool.length); } while (usedAppIdxs.has(idx) && usedAppIdxs.size < appPool.length);
    usedAppIdxs.add(idx);
    const app = appPool[idx];
    const baseMins = Math.floor(rand() * 60 * app.weight / 3 + 5);
    appUsage.push({ name: app.name, icon: app.icon, minutes: baseMins });
  }
  appUsage.sort((a, b) => b.minutes - a.minutes);
  // Top apps get app_open events
  appUsage.slice(0, 3).forEach(app => {
    const h = Math.floor(rand() * 16 + 7);
    const m = Math.floor(rand() * 60);
    events.push({
      time: `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`,
      type: "app_open",
      detail: app.name,
      duration: app.minutes,
    });
  });

  // Spending
  const spending = getSpendingForPersona(traits, rand);
  const spendingTotal = +spending.reduce((s, it) => s + it.amount, 0).toFixed(2);
  spending.forEach(sp => {
    events.push({ time: sp.time, type: "payment", detail: sp.description, amount: sp.amount });
  });

  // Monitor user count
  const monitorUserCount = Math.floor(rand() * 8 + 1);
  for (let i = 0; i < Math.min(monitorUserCount, 3); i++) {
    const h = Math.floor(rand() * 18 + 6);
    const m = Math.floor(rand() * 60);
    events.push({
      time: `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`,
      type: "monitor_user",
    });
  }

  // Charging records
  const chargingRecords: ChargingRecord[] = [];
  const chargeCount = Math.floor(rand() * 2) + 1;
  for (let i = 0; i < chargeCount; i++) {
    const startH = Math.floor(rand() * 20 + 1);
    const startM = Math.floor(rand() * 60);
    const startBatt = Math.floor(rand() * 30 + 5);
    chargingRecords.push({
      time: `${startH.toString().padStart(2, "0")}:${startM.toString().padStart(2, "0")}`,
      battery: startBatt,
      type: "start",
    });
    events.push({
      time: `${startH.toString().padStart(2, "0")}:${startM.toString().padStart(2, "0")}`,
      type: "charge_start",
      battery: startBatt,
    });
    const endH = Math.min(startH + Math.floor(rand() * 2 + 1), 23);
    const endM = Math.floor(rand() * 60);
    const endBatt = Math.min(startBatt + Math.floor(rand() * 50 + 30), 100);
    chargingRecords.push({
      time: `${endH.toString().padStart(2, "0")}:${endM.toString().padStart(2, "0")}`,
      battery: endBatt,
      type: "end",
    });
    events.push({
      time: `${endH.toString().padStart(2, "0")}:${endM.toString().padStart(2, "0")}`,
      type: "charge_end",
      battery: endBatt,
    });
  }
  const currentBattery = Math.floor(rand() * 60 + 20);

  events.sort((a, b) => a.time.localeCompare(b.time));

  // Phone model
  let phoneModel: string;
  if (traits.prefersApple) {
    const applePhones = ["iPhone 16 Pro Max", "iPhone 16 Pro", "iPhone 15 Pro", "iPhone 16"];
    phoneModel = traits.isRich ? applePhones[0] : applePhones[Math.floor(rand() * applePhones.length)];
  } else if (traits.prefersAndroid) {
    const androidPhones = ["HUAWEI Mate 70 Pro", "Xiaomi 15 Ultra", "OPPO Find X8", "vivo X200"];
    phoneModel = androidPhones[Math.floor(rand() * androidPhones.length)];
  } else {
    const allPhones = traits.isRich 
      ? ["iPhone 16 Pro Max", "HUAWEI Mate 70 RS", "Samsung Galaxy S25 Ultra"]
      : ["iPhone 15", "Xiaomi 14", "OPPO Reno12", "HONOR Magic6", "vivo S19"];
    phoneModel = allPhones[Math.floor(rand() * allPhones.length)];
  }

  const wifiSuffix = Math.floor(rand() * 9000 + 1000);
  const homeWifi = personaName + "的Wi-Fi";
  let wifiName: string;
  const wifiRoll = rand();
  if (traits.archetype === "student") {
    wifiName = wifiRoll < 0.5 ? "eduroam" : wifiRoll < 0.7 ? `Campus-${wifiSuffix}` : homeWifi;
  } else if (traits.archetype === "office") {
    wifiName = wifiRoll < 0.5 ? `Office-${wifiSuffix}` : wifiRoll < 0.7 ? `TP-LINK_${wifiSuffix}` : homeWifi;
  } else {
    wifiName = wifiRoll < 0.4 ? homeWifi : wifiRoll < 0.6 ? `ChinaNet-${wifiSuffix}` : `TP-LINK_${wifiSuffix}`;
  }

  const isCharging = rand() < (traits.archetype === "gamer" ? 0.5 : 0.3);

  const distance = rand() < 0.4 ? Math.floor(rand() * 500) : Math.floor(rand() * 5000 + 500);
  const distanceStr = distance < 1000 ? `<${distance}M` : `${(distance / 1000).toFixed(1)}KM`;
  const isNear = distance < 500;

  const allLocations = traits.locationHints.length > 0 ? traits.locationHints : ["家中", "公司", "商场"];
  const locationName = allLocations[Math.floor(rand() * allLocations.length)];
  const stayHours = Math.floor(rand() * 8 + 1);
  const stayMins = Math.floor(rand() * 60);

  const lastUnlockMins = Math.floor(rand() * 120);

  const wifiConnectTime = `${Math.floor(rand() * 24).toString().padStart(2, "0")}:${Math.floor(rand() * 60).toString().padStart(2, "0")}`;
  const mobileDataTime = `${Math.floor(rand() * 12).toString().padStart(2, "0")}:${Math.floor(rand() * 60).toString().padStart(2, "0")}`;

  return {
    hourlyUsage, totalHours, totalMins, totalMinutes,
    unlockCount, events, wifiName, phoneModel,
    isCharging, distanceStr, isNear, locationName,
    stayHours, stayMins, lastUnlockMins,
    wifiConnectTime, mobileDataTime,
    callRecords, callTotalMinutes,
    appUsage, spending, spendingTotal,
    monitorUserCount, chargingRecords, currentBattery,
  };
}

// ==================== Notification System ====================

export const NOTIF_STORAGE_PREFIX = "phone_monitor_notif_";

export function getNotifToggles(personaId: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(NOTIF_STORAGE_PREFIX + personaId);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

export function saveNotifToggles(personaId: string, toggles: Record<string, boolean>) {
  localStorage.setItem(NOTIF_STORAGE_PREFIX + personaId, JSON.stringify(toggles));
}

/** Generate a random notification message based on persona traits and enabled toggles. */
export function generateNotification(
  personaName: string,
  traits: PersonaTraits,
  enabledToggles: Record<string, boolean>
): string | null {
  const enabled = Object.entries(enabledToggles).filter(([, v]) => v).map(([k]) => k);
  if (enabled.length === 0) return null;

  const now = new Date();
  const hour = now.getHours();
  const timeStr = `${hour.toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
  
  const isLateNight = hour >= 23 || hour < 5;
  const candidates = enabled.filter(k => k !== "latenight" || isLateNight);
  if (candidates.length === 0) return null;
  
  const pick = candidates[Math.floor(Math.random() * candidates.length)];

  const locationOptions = traits.locationHints.length > 0 ? traits.locationHints : ["某个地方"];
  const randomLoc = locationOptions[Math.floor(Math.random() * locationOptions.length)];

  switch (pick) {
    case "unlock":
      return `📱 ${personaName} 在 ${timeStr} 解锁了手机`;
    case "location": {
      const actions = [`到达了「${randomLoc}」`, `离开了「${randomLoc}」`];
      return `📍 ${personaName} ${actions[Math.floor(Math.random() * actions.length)]}`;
    }
    case "charging": {
      return Math.random() > 0.5
        ? `🔋 ${personaName} 的手机开始充电`
        : `🔌 ${personaName} 的手机已拔掉充电器`;
    }
    case "wifi": {
      const wifiSuffix = Math.floor(Math.random() * 9000 + 1000);
      const wifiOptions = traits.archetype === "student" 
        ? ["eduroam", `Campus-${wifiSuffix}`]
        : traits.archetype === "office"
        ? [`Office-${wifiSuffix}`, `TP-LINK_${wifiSuffix}`]
        : [`ChinaNet-${wifiSuffix}`, personaName + "的Wi-Fi"];
      const wifiName = wifiOptions[Math.floor(Math.random() * wifiOptions.length)];
      return `📶 ${personaName} 连接了WiFi「${wifiName}」`;
    }
    case "latenight": {
      if (hour >= 23 || hour < 5) {
        return `🌙 ${personaName} 在 ${timeStr} 仍在使用手机 (熬夜提醒)`;
      }
      return null;
    }
    case "walking":
      return `🚶 ${personaName} 正在边走边使用手机`;
    case "screentime": {
      const hours = Math.floor(Math.random() * 3 + 1);
      return `⏱️ ${personaName} 今天已使用手机 ${hours} 小时`;
    }
    case "sensitive":
      return `⚠️ ${personaName} 修改了手机隐私设置`;
    case "call": {
      const duration = Math.floor(Math.random() * 10 + 1);
      return Math.random() > 0.5
        ? `📞 ${personaName} 接听了一个电话 (${duration}分钟)`
        : `📞 ${personaName} 拨出了一个电话`;
    }
    default:
      return null;
  }
}

// ==================== Notification Settings ====================

interface NotifSetting {
  key: string;
  label: string;
  sublabel?: string;
}

const defaultNotifSettings: NotifSetting[] = [
  { key: "unlock", label: "对方打开手机提醒我", sublabel: "随机间隔推送" },
  { key: "location", label: "对方离开到达提醒我" },
  { key: "charging", label: "对方充电提醒我" },
  { key: "wifi", label: "对方WIFI网络状态提醒我" },
  { key: "latenight", label: "对方熬夜玩手机提醒我", sublabel: "23:00之后" },
  { key: "walking", label: "对方边走边玩手机提醒我" },
  { key: "screentime", label: "对方手机屏幕使用时间提醒我", sublabel: "随机间隔推送" },
  { key: "sensitive", label: "对方敏感设置提醒我" },
  { key: "call", label: "对方手机接打电话提醒我" },
];

// ==================== Event Timeline Helpers ====================

function getEventIcon(type: PhoneEvent["type"]) {
  switch (type) {
    case "lock": return <Lock size={14} className="text-gray-500" />;
    case "unlock": return <Unlock size={14} className="text-green-500" />;
    case "call_in": return <PhoneIncoming size={14} className="text-blue-500" />;
    case "call_out": return <PhoneOutgoing size={14} className="text-indigo-500" />;
    case "charge_start": return <BatteryCharging size={14} className="text-green-500" />;
    case "charge_end": return <Zap size={14} className="text-amber-500" />;
    case "app_open": return <Smartphone size={14} className="text-purple-500" />;
    case "payment": return <CreditCard size={14} className="text-orange-500" />;
    case "monitor_user": return <Eye size={14} className="text-red-500" />;
  }
}

function getEventText(evt: PhoneEvent, personaName: string): string {
  switch (evt.type) {
    case "lock": return "锁定了手机";
    case "unlock": return "解锁了手机";
    case "call_in": return `接听来电「${evt.detail}」${evt.duration ? ` ${evt.duration}分钟` : ""}`;
    case "call_out": return `拨出电话「${evt.detail}」${evt.duration ? ` ${evt.duration}分钟` : ""}`;
    case "charge_start": return `开始充电 · 电量${evt.battery}%`;
    case "charge_end": return `结束充电 · 电量${evt.battery}%`;
    case "app_open": return `打开了「${evt.detail}」${evt.duration ? ` 使用${evt.duration}分钟` : ""}`;
    case "payment": return `${evt.detail} · ¥${evt.amount?.toFixed(2)}`;
    case "monitor_user": return `查看了你的手机状态`;
  }
}

function getEventColor(type: PhoneEvent["type"]): string {
  switch (type) {
    case "lock": return "bg-gray-100";
    case "unlock": return "bg-green-50";
    case "call_in": case "call_out": return "bg-blue-50";
    case "charge_start": case "charge_end": return "bg-green-50";
    case "app_open": return "bg-purple-50";
    case "payment": return "bg-orange-50";
    case "monitor_user": return "bg-red-50";
  }
}

// ==================== Main Component ====================

export const PhoneMonitor: React.FC<{
  personaId: string;
  personaName: string;
  personaAvatar: string;
  personaDesc: string;
  personaGender?: string;
  personaCity?: string;
  sessionCreatedAt?: number;
  isMonitoredByChar?: boolean;
  onClose: () => void;
  onNotify?: (text: string) => void;
  onHiddenNotify?: (text: string) => void;
  schedule?: ScheduleItem[];
  worldBookContext?: string;
  personaScenario?: string;
  personaFirstMessage?: string;
  recentMessagesContext?: string;
  userName?: string;
}> = ({ personaId, personaName, personaAvatar, personaDesc, personaGender, personaCity, sessionCreatedAt, isMonitoredByChar, onClose, onNotify, onHiddenNotify, schedule, worldBookContext, personaScenario, personaFirstMessage, recentMessagesContext, userName }) => {
  const [currentPage, setCurrentPage] = useState(0);
  const [selectedDateIdx, setSelectedDateIdx] = useState(99);
  const [notifToggles, setNotifToggles] = useState<Record<string, boolean>>(() => {
    const saved = getNotifToggles(personaId);
    if (Object.keys(saved).length > 0) return saved;
    const defaults: Record<string, boolean> = {};
    defaultNotifSettings.forEach((s) => (defaults[s.key] = false));
    return defaults;
  });

  // Process {{char}}/{{user}} template variables in persona desc & scenario
  const processedDesc = useMemo(() => {
    let d = personaDesc || "";
    d = d.replace(/\{\{char\}\}/gi, personaName);
    d = d.replace(/\{\{user\}\}/gi, userName || "用户");
    return d;
  }, [personaDesc, personaName, userName]);

  const processedScenario = useMemo(() => {
    if (!personaScenario) return "";
    let s = personaScenario;
    s = s.replace(/\{\{char\}\}/gi, personaName);
    s = s.replace(/\{\{user\}\}/gi, userName || "用户");
    return s;
  }, [personaScenario, personaName, userName]);

  const processedFirstMessage = useMemo(() => {
    if (!personaFirstMessage) return "";
    let f = personaFirstMessage;
    f = f.replace(/\{\{char\}\}/gi, personaName);
    f = f.replace(/\{\{user\}\}/gi, userName || "用户");
    return f;
  }, [personaFirstMessage, personaName, userName]);

  // Combine desc + scenario for richer trait parsing
  const combinedDescForTraits = useMemo(() => {
    return [processedDesc, processedScenario].filter(Boolean).join("\n");
  }, [processedDesc, processedScenario]);

  const traits = useMemo(() => parsePersonaTraits(combinedDescForTraits, personaGender, personaCity), [combinedDescForTraits, personaGender, personaCity]);

  // Session-level seed: changes each time the monitor is opened (each mount)
  // Uses a time-bucket so data stays stable during a single viewing session (~30min buckets)
  const sessionSeed = useMemo(() => Math.floor(Date.now() / 1800000), []);

  // Real-time clock that updates every 60s for live data capping
  const [nowTime, setNowTime] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNowTime(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);

  // Toast feedback for notification toggles
  const [notifToast, setNotifToast] = useState<string | null>(null);
  const notifToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleToggle = useCallback((key: string) => {
    setNotifToggles(prev => {
      const next = { ...prev, [key]: !prev[key] };
      saveNotifToggles(personaId, next);
      return next;
    });
  }, [personaId]);

  // Date list
  const dates = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startDate = sessionCreatedAt ? new Date(sessionCreatedAt) : new Date(today.getTime() - 6 * 86400000);
    startDate.setHours(0, 0, 0, 0);
    
    const dayCount = Math.min(
      Math.floor((today.getTime() - startDate.getTime()) / 86400000) + 1,
      7
    );
    
    const arr: { label: string; dateStr: string }[] = [];
    for (let i = dayCount - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      arr.push({
        label: i === 0 ? "今天" : d.getDate().toString().padStart(2, "0"),
        dateStr: d.toISOString().slice(0, 10),
      });
    }
    return arr;
  }, [sessionCreatedAt]);

  const selectedDate = dates[Math.min(selectedDateIdx, dates.length - 1)];
  // refreshCounter is included so manual refresh also varies the local fallback
  const [refreshCounter, setRefreshCounter] = useState(0);
  const effectiveSeed = sessionSeed + refreshCounter * 1013;
  const localDayData = useMemo(() => generateDayData(selectedDate.dateStr, personaName, traits, effectiveSeed), [selectedDate.dateStr, personaName, traits, effectiveSeed]);

  // AI-generated data
  const [aiDayData, setAiDayData] = useState<DayData | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(true);
  const [aiSource, setAiSource] = useState<"ai" | "local">("local");
  const aiCacheRef = useRef<Record<string, DayData>>({});
  const [hasApiConfig, setHasApiConfig] = useState(true);
  const [aiError, setAiError] = useState<string | null>(null);
  const [showAiError, setShowAiError] = useState(false);

  const scheduleRef = useRef(schedule);
  scheduleRef.current = schedule;
  const personaNameRef = useRef(personaName);
  personaNameRef.current = personaName;
  const personaDescRef = useRef(processedDesc);
  personaDescRef.current = processedDesc;
  const personaGenderRef = useRef(personaGender);
  personaGenderRef.current = personaGender;
  const personaCityRef = useRef(personaCity);
  personaCityRef.current = personaCity;
  const localDayDataRef = useRef(localDayData);
  localDayDataRef.current = localDayData;
  const worldBookContextRef = useRef(worldBookContext);
  worldBookContextRef.current = worldBookContext;
  const scenarioRef = useRef(processedScenario);
  scenarioRef.current = processedScenario;
  const firstMessageRef = useRef(processedFirstMessage);
  firstMessageRef.current = processedFirstMessage;
  const recentMessagesContextRef = useRef(recentMessagesContext);
  recentMessagesContextRef.current = recentMessagesContext;

  useEffect(() => {
    const cacheKey = `${personaId}_${selectedDate.dateStr}`;
    // Skip cache when manually refreshing (refreshCounter > 0)
    if (refreshCounter === 0 && aiCacheRef.current[cacheKey]) {
      setAiDayData(aiCacheRef.current[cacheKey]);
      setAiSource("ai");
      setIsAiLoading(false);
      return;
    }
    // On refresh, clear the cache entry so fresh data is generated
    if (refreshCounter > 0) {
      delete aiCacheRef.current[cacheKey];
    }

    const config = getActiveConfig();
    if (!config || !config.apiKey) {
      setAiDayData(null);
      setAiSource("local");
      setIsAiLoading(false);
      setHasApiConfig(false);
      return;
    }

    setHasApiConfig(true);
    let cancelled = false;
    setIsAiLoading(true);
    setAiError(null);

    const curSchedule = scheduleRef.current;
    const curPersonaName = personaNameRef.current;
    const curPersonaDesc = personaDescRef.current;
    const curPersonaGender = personaGenderRef.current;
    const curPersonaCity = personaCityRef.current;
    const curLocalDayData = localDayDataRef.current;
    const curWorldBookContext = worldBookContextRef.current;
    const curScenario = scenarioRef.current;
    const curFirstMessage = firstMessageRef.current;
    const curRecentMessagesContext = recentMessagesContextRef.current;

    const scheduleStr = curSchedule && curSchedule.length > 0
      ? "\n\nToday's schedule:\n" + curSchedule.map(s => `${s.time} - ${s.activity}`).join("\n")
      : "";

    const worldBookStr = curWorldBookContext
      ? `\n\nWorld Book / Lore Context (use this to enrich your generation with setting-specific details):\n${curWorldBookContext}`
      : "";

    const scenarioStr = curScenario
      ? `\nScenario/Setting: ${curScenario}`
      : "";

    const firstMsgStr = curFirstMessage
      ? `\nCharacter's typical opening behavior: ${curFirstMessage.substring(0, 300)}`
      : "";

    const recentMsgsStr = curRecentMessagesContext
      ? `\n\nRecent conversation context (use this to make the phone data consistent with what the character has been doing):\n${curRecentMessagesContext}`
      : "";

    // Build a randomization hint to prevent AI from generating identical data on repeated calls
    const variationSeed = Math.floor(Math.random() * 10000);

    const prompt = `You are generating realistic phone monitoring data for a fictional character in a roleplay chat app.

=== CHARACTER PROFILE (READ EVERY WORD CAREFULLY) ===
Name: ${curPersonaName}
Full description:
${curPersonaDesc}${scenarioStr}${firstMsgStr}
Gender: ${curPersonaGender || "unknown"}
City/Location: ${curPersonaCity || "unknown"}
Date: ${selectedDate.dateStr}${scheduleStr}${worldBookStr}${recentMsgsStr}

=== ABSOLUTE CORE REQUIREMENT ===
You MUST read the CHARACTER PROFILE above word by word. The data you generate must be DEEPLY and SPECIFICALLY derived from THIS character's personality, habits, relationships, lifestyle, job, hobbies, economic status, social circle, and daily routine AS DESCRIBED ABOVE.

CRITICAL RULES:
- DO NOT generate generic/template data. Every single field must feel like it belongs to THIS PARTICULAR person.
- If the character description mentions specific people (friends, family, lovers, colleagues), those EXACT people should appear in call records and contacts.
- If the character has specific hobbies or interests, those should dominate the app usage.
- If the character has a specific job or student status, the location and schedule should reflect that.
- If the character has a specific economic status, spending amounts and phone model should match.
- If the scenario describes a specific setting or situation, the phone data should be consistent with it.

Think step by step about THIS character:
1. APP USAGE: What apps would "${curPersonaName}" specifically use based on their exact description? Consider their job, hobbies, personality, age, social circle. Use real Chinese/international app names.
2. CONTACTS: Who is specifically mentioned or implied in "${curPersonaName}"'s life? Use their actual names/titles from the description. Add realistic contact name formats (e.g., "闺蜜小雨", "老板张总", "妈妈❤️").
3. SPENDING: What would "${curPersonaName}" specifically spend money on today? Match their economic status and interests precisely.
4. LOCATION: Where would "${curPersonaName}" be RIGHT NOW on ${selectedDate.dateStr}? Infer from their daily routine, job, and the scenario.
5. PHONE MODEL: What phone fits "${curPersonaName}"'s personality, age, and economic status?
6. SCREEN TIME: When does "${curPersonaName}" use their phone most? Night owl vs early bird, class hours vs office hours, etc.

Variation seed: ${variationSeed} (use this to ensure unique generation each time)

=== JSON FORMAT ===
{
  "locationName": string (where they are right now - be specific, not generic),
  "phoneModel": string (a real phone model fitting this character),
  "wifiName": string (WiFi network name fitting their current location),
  "isCharging": boolean,
  "currentBattery": number (10-100),
  "distanceStr": string (e.g. "<200M" or "3.5KM"),
  "isNear": boolean,
  "stayHours": number (1-12),
  "stayMins": number (0-59),
  "lastUnlockMins": number (0-180),
  "unlockCount": number (10-60),
  "wifiConnectTime": string (HH:mm),
  "mobileDataTime": string (HH:mm),
  "hourlyUsage": [{hour: 0-23, minutes: 0-60, label: "HH:00"}] (24 items),
  "callRecords": [{"time": "HH:mm", "contact": string, "duration": number, "type": "in"|"out"}] (2-6 calls with character-specific contacts),
  "appUsage": [{"name": string, "icon": string (emoji), "minutes": number}] (6-8 apps sorted by usage, character-specific),
  "spending": [{"time": "HH:mm", "description": string, "amount": number}] (1-5 items, character-specific),
  "monitorUserCount": number (0-10),
  "chargingRecords": [{"time": "HH:mm", "battery": number, "type": "start"|"end"}] (1-3 events)
}

FINAL REMINDER: Re-read the CHARACTER PROFILE above one more time before generating. Every contact name, app, spending item, and location MUST be directly derived from or strongly implied by the character description and scenario. If the character is a "高中生" (high school student), they should NOT have office apps. If the character is "富二代" (rich kid), their spending should reflect that. If specific people are named in the description, they MUST appear in contacts.

Return ONLY raw JSON. No markdown, no explanation, no code blocks. All text fields in Chinese.`;

    (async () => {
      try {
        const base = normalizeBaseUrl(config.baseUrl);
        const chatUrl = base.endsWith('/v1') ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
        await waitForRateSlot();
        const response = await apiFetch(chatUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            model: config.model,
            messages: [
              { role: "system", content: `You generate hyper-realistic, character-specific phone monitoring data in JSON format.
CRITICAL: You MUST carefully read the ENTIRE character profile word by word. Every single data point — app names, contacts, spending, location, phone model, WiFi name — must be DIRECTLY derived from THIS specific character's personality, habits, job, relationships, hobbies, economic status, and social circle as described in their profile.
DO NOT use generic/template data. If the character is a student, their data must reflect student life. If rich, spending must be high. If they have named friends/family, those EXACT names must appear in call records.
Output raw JSON only, all text in Chinese.` },
              { role: "user", content: prompt }
            ],
            temperature: 0.75,
            max_tokens: 3000,
          }),
        }, 45000);

        if (cancelled) return;

        if (!response.ok) {
          const errBody = await response.text().catch(() => "");
          throw new Error(`API 返回 ${response.status}${errBody ? `: ${errBody.substring(0, 200)}` : ""}`);
        }
        const json = await response.json();
        const text = json.choices?.[0]?.message?.content || "";

        if (!text) throw new Error("API 返回内容为空");

        // Try to extract JSON - handle both raw JSON and markdown-wrapped JSON
        let jsonStr: string | null = null;
        const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)```/);
        if (codeBlockMatch) {
          const inner = codeBlockMatch[1].match(/\{[\s\S]*\}/);
          if (inner) jsonStr = inner[0];
        }
        if (!jsonStr) {
          const directMatch = text.match(/\{[\s\S]*\}/);
          if (directMatch) jsonStr = directMatch[0];
        }
        if (!jsonStr) throw new Error("AI 响应中未找到 JSON 数据");

        const parsed = JSON.parse(jsonStr);

        const aiHourly = Array.isArray(parsed.hourlyUsage) && parsed.hourlyUsage.length === 24
          ? parsed.hourlyUsage.map((h: any, i: number) => ({
              hour: i,
              minutes: Math.min(Math.max(Number(h.minutes) || 0, 0), 60),
              label: `${i.toString().padStart(2, "0")}:00`,
            }))
          : curLocalDayData.hourlyUsage;

        const aiTotalMinutes = aiHourly.reduce((s: number, h: any) => s + h.minutes, 0);

        // Parse call records
        const aiCallRecords: CallRecord[] = Array.isArray(parsed.callRecords)
          ? parsed.callRecords.map((r: any) => ({
              time: r.time || "12:00",
              contact: r.contact || "未知",
              duration: Number(r.duration) || 1,
              type: r.type === "out" ? "out" as const : "in" as const,
            }))
          : curLocalDayData.callRecords;

        // Parse app usage
        const aiAppUsage: AppUsageItem[] = Array.isArray(parsed.appUsage)
          ? parsed.appUsage.map((a: any) => ({
              name: a.name || "未知应用",
              icon: a.icon || "📱",
              minutes: Number(a.minutes) || 0,
            })).sort((a: AppUsageItem, b: AppUsageItem) => b.minutes - a.minutes)
          : curLocalDayData.appUsage;

        // Parse spending
        const aiSpending: SpendingItem[] = Array.isArray(parsed.spending)
          ? parsed.spending.map((s: any) => ({
              time: s.time || "12:00",
              description: s.description || "消费",
              amount: Number(s.amount) || 0,
            }))
          : curLocalDayData.spending;

        // Parse charging records
        const aiChargingRecords: ChargingRecord[] = Array.isArray(parsed.chargingRecords)
          ? parsed.chargingRecords.map((c: any) => ({
              time: c.time || "12:00",
              battery: Number(c.battery) || 50,
              type: c.type === "end" ? "end" as const : "start" as const,
            }))
          : curLocalDayData.chargingRecords;

        // Build rich events from AI data
        const aiEvents: PhoneEvent[] = [];
        // Lock/unlock events (reuse local since AI doesn't generate these granularly)
        curLocalDayData.events
          .filter(e => e.type === "lock" || e.type === "unlock")
          .slice(0, 20)
          .forEach(e => aiEvents.push(e));
        // Call events
        aiCallRecords.forEach(r => {
          aiEvents.push({
            time: r.time,
            type: r.type === "in" ? "call_in" : "call_out",
            detail: r.contact,
            duration: r.duration,
          });
        });
        // Payment events
        aiSpending.forEach(s => {
          aiEvents.push({ time: s.time, type: "payment", detail: s.description, amount: s.amount });
        });
        // Charging events
        aiChargingRecords.forEach(c => {
          aiEvents.push({ time: c.time, type: c.type === "start" ? "charge_start" : "charge_end", battery: c.battery });
        });
        // Monitor user events
        const aiMonitorCount = Number(parsed.monitorUserCount) || 0;
        for (let i = 0; i < Math.min(aiMonitorCount, 5); i++) {
          const h = Math.floor(Math.random() * 16 + 7);
          const m = Math.floor(Math.random() * 60);
          aiEvents.push({
            time: `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`,
            type: "monitor_user",
          });
        }
        // App open events for top 3
        aiAppUsage.slice(0, 3).forEach(app => {
          const h = Math.floor(Math.random() * 16 + 7);
          const m = Math.floor(Math.random() * 60);
          aiEvents.push({
            time: `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`,
            type: "app_open",
            detail: app.name,
            duration: app.minutes,
          });
        });
        aiEvents.sort((a, b) => a.time.localeCompare(b.time));

        const result: DayData = {
          hourlyUsage: aiHourly,
          totalHours: Math.floor(aiTotalMinutes / 60),
          totalMins: aiTotalMinutes % 60,
          totalMinutes: aiTotalMinutes,
          unlockCount: Number(parsed.unlockCount) || curLocalDayData.unlockCount,
          events: aiEvents,
          wifiName: parsed.wifiName || curLocalDayData.wifiName,
          phoneModel: parsed.phoneModel || curLocalDayData.phoneModel,
          isCharging: typeof parsed.isCharging === "boolean" ? parsed.isCharging : curLocalDayData.isCharging,
          distanceStr: parsed.distanceStr || curLocalDayData.distanceStr,
          isNear: typeof parsed.isNear === "boolean" ? parsed.isNear : curLocalDayData.isNear,
          locationName: parsed.locationName || curLocalDayData.locationName,
          stayHours: Number(parsed.stayHours) || curLocalDayData.stayHours,
          stayMins: Number(parsed.stayMins) || curLocalDayData.stayMins,
          lastUnlockMins: Number(parsed.lastUnlockMins) || curLocalDayData.lastUnlockMins,
          wifiConnectTime: parsed.wifiConnectTime || curLocalDayData.wifiConnectTime,
          mobileDataTime: parsed.mobileDataTime || curLocalDayData.mobileDataTime,
          callRecords: aiCallRecords,
          callTotalMinutes: aiCallRecords.reduce((s, r) => s + r.duration, 0),
          appUsage: aiAppUsage,
          spending: aiSpending,
          spendingTotal: +aiSpending.reduce((s, it) => s + it.amount, 0).toFixed(2),
          monitorUserCount: aiMonitorCount,
          chargingRecords: aiChargingRecords,
          currentBattery: Number(parsed.currentBattery) || curLocalDayData.currentBattery,
        };

        if (!cancelled) {
          aiCacheRef.current[cacheKey] = result;
          setAiDayData(result);
          setAiSource("ai");
          setAiError(null);
          setShowAiError(false);
        }
      } catch (err: any) {
        console.warn("PhoneMonitor AI generation failed, using local fallback:", err);
        if (!cancelled) {
          const errMsg = err?.message || String(err);
          setAiError(errMsg);
          setAiDayData(null);
          setAiSource("local");
        }
      } finally {
        if (!cancelled) setIsAiLoading(false);
      }
    })();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate.dateStr, personaId, refreshCounter]);

  const rawDayData = aiDayData || localDayData;

  // Time-cap data for "today" so nothing exceeds the current time
  const isToday = selectedDate.dateStr === new Date().toISOString().slice(0, 10);
  const dayData = useMemo(() => {
    if (!isToday) return rawDayData;

    const curHour = nowTime.getHours();
    const curMin = nowTime.getMinutes();
    const nowStr = `${curHour.toString().padStart(2, "0")}:${curMin.toString().padStart(2, "0")}`;
    const dayProgress = Math.max(0.01, (curHour * 60 + curMin) / (24 * 60));

    // Zero out future hours, scale current hour proportionally
    const hourlyUsage = rawDayData.hourlyUsage.map(h => {
      if (h.hour > curHour) return { ...h, minutes: 0 };
      if (h.hour === curHour) return { ...h, minutes: Math.round(h.minutes * (curMin / 60)) };
      return h;
    });
    const totalMinutes = hourlyUsage.reduce((s, h) => s + h.minutes, 0);

    // Filter time-stamped records
    const events = rawDayData.events.filter(e => e.time <= nowStr);
    const callRecords = rawDayData.callRecords.filter(c => c.time <= nowStr);
    const spending = rawDayData.spending.filter(s => s.time <= nowStr);
    const chargingRecords = rawDayData.chargingRecords.filter(c => c.time <= nowStr);

    // Scale cumulative values
    const appUsage = rawDayData.appUsage.map(a => ({
      ...a,
      minutes: Math.max(1, Math.round(a.minutes * dayProgress)),
    })).sort((a, b) => b.minutes - a.minutes);

    const unlockCount = Math.max(1, Math.round(rawDayData.unlockCount * dayProgress));
    const lastUnlockMins = Math.min(rawDayData.lastUnlockMins, (curMin % 12) + 3);

    // Stay time capped to time of day
    const maxStayMins = curHour * 60 + curMin;
    const rawStayMins = rawDayData.stayHours * 60 + rawDayData.stayMins;
    const cappedStayMins = Math.min(rawStayMins, maxStayMins);

    // Cap network times
    const wifiConnectTime = rawDayData.wifiConnectTime <= nowStr ? rawDayData.wifiConnectTime : nowStr;
    const mobileDataTime = rawDayData.mobileDataTime <= nowStr ? rawDayData.mobileDataTime : null;

    return {
      ...rawDayData,
      hourlyUsage,
      totalMinutes,
      totalHours: Math.floor(totalMinutes / 60),
      totalMins: totalMinutes % 60,
      events,
      callRecords,
      callTotalMinutes: callRecords.reduce((s, r) => s + r.duration, 0),
      spending,
      spendingTotal: +spending.reduce((s, it) => s + it.amount, 0).toFixed(2),
      chargingRecords,
      unlockCount,
      appUsage,
      lastUnlockMins,
      stayHours: Math.floor(cappedStayMins / 60),
      stayMins: cappedStayMins % 60,
      wifiConnectTime,
      mobileDataTime: mobileDataTime || rawDayData.mobileDataTime,
    };
  }, [rawDayData, isToday, nowTime]);

  const pageTitles = ["\u4eca\u65e5\u6982\u89c8", "\u4eca\u65e5\u624b\u673a\u4f7f\u7528\u8bb0\u5f55", "\u81ea\u52a8\u62a5\u5907"];
  const updateTime = `${nowTime.getHours().toString().padStart(2, "0")}:${nowTime.getMinutes().toString().padStart(2, "0")}:${nowTime.getSeconds().toString().padStart(2, "0")}`;

  const showLoadingOverlay = isAiLoading && hasApiConfig && currentPage < 2;

  // Page 1 event filter state
  const [eventFilter, setEventFilter] = useState<"all" | PhoneEvent["type"]>("all");
  const filteredEvents = useMemo(() => {
    if (eventFilter === "all") return dayData.events;
    return dayData.events.filter(e => e.type === eventFilter);
  }, [dayData.events, eventFilter]);

  return (
    <motion.div
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", damping: 28, stiffness: 220 }}
      className="absolute inset-0 bg-[#f5f5f0] z-50 flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="h-14 px-4 flex items-center justify-between shrink-0 bg-white/80 backdrop-blur-xl border-b border-gray-200/50 relative z-10">
        <button onClick={currentPage === 0 ? onClose : () => setCurrentPage(p => p - 1)} className="p-1 -ml-1 active:scale-90">
          <ChevronLeft size={26} className="text-gray-900" />
        </button>
        <div className="flex flex-col items-center">
          <span className="text-[10px] text-gray-400">{currentPage + 1}/{pageTitles.length}</span>
          <span className="text-[16px] text-gray-900">{pageTitles[currentPage]}</span>
        </div>
        <button
          className="p-1 active:scale-90 relative"
          onClick={() => {
            setRefreshCounter(c => c + 1);
            // Also bump the local fallback with a new session seed
          }}
          disabled={isAiLoading}
        >
          <RefreshCw size={20} className={`text-gray-500 ${isAiLoading ? "animate-spin" : ""}`} />
          {/* Data source dot indicator */}
          <span className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ${
            aiSource === "ai" ? "bg-green-400" : hasApiConfig ? "bg-amber-400" : "bg-gray-300"
          }`} />
        </button>
      </div>

      {/* Reverse monitoring banner */}
      {isMonitoredByChar && (
        <div className="shrink-0 bg-gradient-to-r from-red-50 via-orange-50 to-amber-50 border-b border-orange-200/50 px-4 py-2.5 flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-red-400 to-orange-400 flex items-center justify-center shrink-0 animate-pulse">
            <span className="text-[14px]">👀</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] text-orange-800">对方也在监控你的手机</p>
            <p className="text-[11px] text-orange-500/80 truncate">{personaName} 已开启反向监控 · 你的使用行为将被通知</p>
          </div>
        </div>
      )}

      {/* Date selector */}
      {currentPage < 2 && (
        <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-gray-100 shrink-0 overflow-x-auto no-scrollbar">
          {dates.map((d, i) => (
            <button
              key={d.dateStr}
              onClick={() => setSelectedDateIdx(i)}
              className={`min-w-[44px] h-[44px] rounded-full flex items-center justify-center text-[15px] shrink-0 transition-colors ${
                i === selectedDateIdx ? "bg-[#3a3a3a] text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      )}

      {/* Page content */}
      <div className="flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          {/* ==================== PAGE 0: Overview ==================== */}
          {currentPage === 0 && (
            <motion.div key="overview" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.2 }} className="p-4 space-y-4 pb-8 relative">
              {showLoadingOverlay && (
                <div className="absolute inset-0 z-20 bg-[#f5f5f0]/90 backdrop-blur-sm flex flex-col items-center justify-center gap-4 min-h-[60vh]">
                  <div className="w-16 h-16 rounded-full border-2 border-green-200 overflow-hidden shadow-lg">
                    <ImageWithFallback src={personaAvatar} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin text-green-500" />
                    <span className="text-[14px] text-gray-600">正在读取 {personaName} 的手机数据...</span>
                  </div>
                  <p className="text-[11px] text-gray-400 text-center px-8">基于角色人设自动生成</p>
                </div>
              )}

              {/* Update time */}
              <div className="flex items-center justify-center gap-2 text-[13px] text-green-600">
                <div className="w-4 h-4 rounded-full bg-green-500 flex items-center justify-center">
                  <svg width="10" height="8" viewBox="0 0 10 8" fill="none"><path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </div>
                更新于：{updateTime}
              </div>

              {/* Distance card */}
              <div className="bg-gradient-to-br from-[#e8f5e9] to-[#f1f8e9] rounded-3xl p-5 relative overflow-hidden">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-8 h-8 rounded-full overflow-hidden border-2 border-white shadow-sm">
                    <ImageWithFallback src={personaAvatar} className="w-full h-full object-cover" />
                  </div>
                  <span className="text-[13px] text-gray-500">{personaName}</span>
                </div>
                <p className="text-[14px] text-gray-600">{dayData.isNear ? "我们很靠近" : "我们有点远"}</p>
                <p className="text-[36px] text-gray-900 mt-1">{dayData.distanceStr}</p>
                <div className="absolute right-4 top-2 w-20 h-20 flex items-center justify-center">
                  <div className="text-[40px]">{dayData.isNear ? "🥰" : "🫶"}</div>
                </div>
              </div>

              {/* Device info card */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <p className="text-[14px] text-gray-600 mb-1">{personaName} 在这里</p>
                <p className="text-[13px] text-gray-400 mb-4">📍 {dayData.locationName}{traits.city ? ` · ${traits.city}` : ""}</p>
                <div className="flex items-center gap-6">
                  <div className="flex flex-col items-center gap-1">
                    <Smartphone size={24} className="text-gray-600" />
                    <span className="text-[11px] text-gray-500 text-center max-w-[80px] truncate">{dayData.phoneModel}</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <Wifi size={24} className="text-green-500" />
                    <span className="text-[11px] text-gray-500 text-center max-w-[80px] truncate">{dayData.wifiName}</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    {dayData.isCharging ? <BatteryCharging size={24} className="text-green-500" /> : <Battery size={24} className="text-gray-400" />}
                    <span className="text-[11px] text-gray-500">{dayData.isCharging ? `充电中 ${dayData.currentBattery}%` : `${dayData.currentBattery}%`}</span>
                  </div>
                </div>
              </div>

              {/* Location card */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <p className="text-[14px] text-gray-700 mb-3">
                  <span className="text-amber-500">✦</span> 对方今天停留1个地方
                </p>
                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-green-200 to-green-300 flex items-center justify-center relative overflow-hidden">
                    <MapPin size={24} className="text-green-700" />
                    <div className="absolute bottom-0 left-0 w-5 h-5 rounded-full bg-orange-500 text-white text-[10px] flex items-center justify-center">1</div>
                  </div>
                  <div>
                    <div className="flex items-center gap-1 text-[13px] text-gray-600">
                      <MapPin size={14} className="text-orange-500" />
                      停留{dayData.stayHours}小时{dayData.stayMins}分钟
                    </div>
                    <p className="text-[12px] text-gray-400 mt-1">● 00:00 📍 {dayData.locationName}</p>
                  </div>
                </div>
              </div>

              {/* Phone report card */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <p className="text-[14px] text-gray-700 mb-4">
                  <span className="text-amber-500">✦</span> 对方今天的手机报告
                </p>
                <div className="flex gap-4">
                  <div className="flex flex-col items-center bg-gradient-to-b from-green-50 to-green-100 rounded-2xl p-4 flex-1">
                    <div className="relative w-20 h-20">
                      <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
                        <circle cx="40" cy="40" r="35" fill="none" stroke="#e0e0e0" strokeWidth="6" />
                        <circle cx="40" cy="40" r="35" fill="none" stroke="#66bb6a" strokeWidth="6" strokeLinecap="round"
                          strokeDasharray={`${(dayData.totalMinutes / (24 * 60)) * 220} 220`} />
                      </svg>
                    </div>
                    <p className="text-[12px] text-gray-500 mt-2">屏幕使用时长</p>
                    <p className="text-[14px] text-gray-900">
                      <span className="text-[20px]">{dayData.totalHours}</span>时
                      <span className="text-[20px]">{dayData.totalMins}</span>分
                    </p>
                  </div>
                  <div className="flex flex-col gap-4 flex-1">
                    <div className="bg-gray-50 rounded-2xl p-3 flex-1">
                      <div className="flex items-center gap-1 mb-1">
                        <div className="w-2 h-2 rounded-full bg-green-500" />
                        <span className="text-[12px] text-gray-500">解锁手机次数</span>
                      </div>
                      <p className="text-gray-900"><span className="text-[24px]">{dayData.unlockCount}</span><span className="text-[13px] text-gray-400">次</span></p>
                    </div>
                    <div className="bg-gray-50 rounded-2xl p-3 flex-1">
                      <div className="flex items-center gap-1 mb-1">
                        <div className="w-2 h-2 rounded-full bg-green-500" />
                        <span className="text-[12px] text-gray-500">最近解锁手机</span>
                      </div>
                      <p className="text-gray-900">
                        <span className="text-[24px]">{Math.floor(dayData.lastUnlockMins / 60)}</span><span className="text-[12px] text-gray-400">小时</span>
                        <span className="text-[24px]">{dayData.lastUnlockMins % 60}</span><span className="text-[12px] text-gray-400">分钟前</span>
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Network records */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <p className="text-[14px] text-gray-700 mb-3">网络记录</p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
                    <Signal size={18} className="text-green-500" />
                    <div>
                      <p className="text-[13px] text-gray-700">连接至 {dayData.wifiName}</p>
                      <p className="text-[11px] text-gray-400">{dayData.wifiConnectTime}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
                    <Signal size={18} className="text-blue-500" />
                    <div>
                      <p className="text-[13px] text-gray-700">使用移动数据</p>
                      <p className="text-[11px] text-gray-400">{dayData.mobileDataTime}</p>
                    </div>
                  </div>
                </div>
              </div>

              <button onClick={() => setCurrentPage(1)} className="w-full py-3 bg-white rounded-2xl shadow-sm flex items-center justify-center gap-2 text-[14px] text-green-600 active:scale-[0.98] transition-transform">
                查看详细使用记录 <ChevronRight size={18} />
              </button>
            </motion.div>
          )}

          {/* ==================== PAGE 1: Usage Detail ==================== */}
          {currentPage === 1 && (
            <motion.div key="usage" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.2 }} className="p-4 space-y-4 pb-8 relative">
              {showLoadingOverlay && (
                <div className="absolute inset-0 z-20 bg-[#f5f5f0]/90 backdrop-blur-sm flex flex-col items-center justify-center gap-4 min-h-[60vh]">
                  <Loader2 size={24} className="animate-spin text-green-500" />
                  <span className="text-[14px] text-gray-600">正在生成使用记录...</span>
                </div>
              )}

              {/* Screen time chart */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <p className="text-[14px] text-gray-600 mb-1">对方的屏幕使用时长</p>
                <p className="text-gray-900 mb-4">
                  <span className="text-[36px] text-green-600">{dayData.totalHours}</span><span className="text-[16px] text-gray-500">时</span>
                  <span className="text-[36px] text-green-600">{dayData.totalMins}</span><span className="text-[16px] text-gray-500">分</span>
                </p>
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dayData.hourlyUsage} margin={{ top: 0, right: 0, bottom: 0, left: -20 }}>
                      <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#999" }} interval={5} axisLine={false} tickLine={false} />
                      <YAxis hide domain={[0, 60]} />
                      <Bar dataKey="minutes" radius={[2, 2, 0, 0]} maxBarSize={10}>
                        {dayData.hourlyUsage.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.minutes > 30 ? "#66bb6a" : entry.minutes > 0 ? "#a5d6a7" : "#e8e8e8"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex justify-between mt-2 text-[10px] text-gray-400">
                  <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span>
                </div>
              </div>

              {/* Quick stats row */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-white rounded-2xl p-3 shadow-sm text-center">
                  <Unlock size={18} className="text-green-500 mx-auto mb-1" />
                  <p className="text-[11px] text-gray-400">解锁</p>
                  <p className="text-[20px] text-gray-900">{dayData.unlockCount}<span className="text-[11px] text-gray-400">次</span></p>
                </div>
                <div className="bg-white rounded-2xl p-3 shadow-sm text-center">
                  <Phone size={18} className="text-blue-500 mx-auto mb-1" />
                  <p className="text-[11px] text-gray-400">通话</p>
                  <p className="text-[20px] text-gray-900">{dayData.callTotalMinutes}<span className="text-[11px] text-gray-400">分钟</span></p>
                </div>
                <div className="bg-white rounded-2xl p-3 shadow-sm text-center">
                  <CreditCard size={18} className="text-orange-500 mx-auto mb-1" />
                  <p className="text-[11px] text-gray-400">支出</p>
                  <p className="text-[20px] text-gray-900">¥{dayData.spendingTotal.toFixed(0)}</p>
                </div>
              </div>

              {/* App Usage Ranking */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <p className="text-[14px] text-gray-700 mb-4">
                  <span className="text-amber-500">✦</span> 软件使用排行
                </p>
                <div className="space-y-3">
                  {dayData.appUsage.slice(0, 8).map((app, i) => {
                    const maxMins = dayData.appUsage[0]?.minutes || 1;
                    const pct = Math.max((app.minutes / maxMins) * 100, 5);
                    const hours = Math.floor(app.minutes / 60);
                    const mins = app.minutes % 60;
                    return (
                      <div key={app.name} className="flex items-center gap-3">
                        <span className="text-[10px] text-gray-400 w-4 text-right">{i + 1}</span>
                        <AppIcon name={app.name} size={28} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[13px] text-gray-700 truncate">{app.name}</span>
                            <span className="text-[12px] text-gray-400 shrink-0 ml-2">
                              {hours > 0 ? `${hours}时${mins}分` : `${mins}分钟`}
                            </span>
                          </div>
                          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${pct}%`,
                                background: i === 0 ? "#66bb6a" : i === 1 ? "#81c784" : i === 2 ? "#a5d6a7" : "#c8e6c9",
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Call Records */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-[14px] text-gray-700">
                    <span className="text-amber-500">✦</span> 通话记录
                  </p>
                  <span className="text-[12px] text-gray-400">{dayData.callRecords.length}通 · {dayData.callTotalMinutes}分钟</span>
                </div>
                <div className="space-y-2">
                  {dayData.callRecords.map((call, i) => (
                    <div key={i} className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
                      {call.type === "in"
                        ? <PhoneIncoming size={16} className="text-blue-500 shrink-0" />
                        : <PhoneOutgoing size={16} className="text-indigo-500 shrink-0" />
                      }
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] text-gray-700 truncate">{call.contact}</span>
                          <span className="text-[11px] text-gray-400 shrink-0 ml-2">{call.time}</span>
                        </div>
                        <p className="text-[11px] text-gray-400">
                          {call.type === "in" ? "来电" : "去电"} · {call.duration}分钟
                        </p>
                      </div>
                    </div>
                  ))}
                  {dayData.callRecords.length === 0 && (
                    <p className="text-[13px] text-gray-400 text-center py-4">今日无通话记录</p>
                  )}
                </div>
              </div>

              {/* Spending Records */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-[14px] text-gray-700">
                    <span className="text-amber-500">✦</span> 今日支出
                  </p>
                  <span className="text-[12px] text-orange-500">¥{dayData.spendingTotal.toFixed(2)}</span>
                </div>
                <div className="space-y-2">
                  {dayData.spending.map((sp, i) => (
                    <div key={i} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                      <div className="flex items-center gap-3">
                        <CreditCard size={16} className="text-orange-400 shrink-0" />
                        <div>
                          <p className="text-[13px] text-gray-700">{sp.description}</p>
                          <p className="text-[11px] text-gray-400">{sp.time}</p>
                        </div>
                      </div>
                      <span className="text-[14px] text-gray-900">-¥{sp.amount.toFixed(2)}</span>
                    </div>
                  ))}
                  {dayData.spending.length === 0 && (
                    <p className="text-[13px] text-gray-400 text-center py-4">今日无支出</p>
                  )}
                </div>
              </div>

              {/* Charging Records */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-[14px] text-gray-700">
                    <span className="text-amber-500">✦</span> 充电记录
                  </p>
                  <span className="text-[12px] text-green-500">当前电量 {dayData.currentBattery}%</span>
                </div>
                <div className="space-y-2">
                  {dayData.chargingRecords.map((cr, i) => (
                    <div key={i} className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
                      {cr.type === "start"
                        ? <BatteryCharging size={16} className="text-green-500 shrink-0" />
                        : <Zap size={16} className="text-amber-500 shrink-0" />
                      }
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] text-gray-700">
                            {cr.type === "start" ? "开始充电" : "充电完成"}
                          </span>
                          <span className="text-[11px] text-gray-400">{cr.time}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${cr.battery}%`,
                                background: cr.battery < 20 ? "#ef4444" : cr.battery < 50 ? "#f59e0b" : "#22c55e",
                              }}
                            />
                          </div>
                          <span className="text-[11px] text-gray-500">{cr.battery}%</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Monitor User Count */}
              {dayData.monitorUserCount > 0 && (
                <div className="bg-gradient-to-br from-red-50 to-orange-50 rounded-3xl p-5 shadow-sm">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-red-400 to-orange-400 flex items-center justify-center">
                      <Eye size={20} className="text-white" />
                    </div>
                    <div>
                      <p className="text-[14px] text-gray-700">对方查看了你的手机</p>
                      <p className="text-[12px] text-orange-500">今日共 {dayData.monitorUserCount} 次</p>
                    </div>
                  </div>
                  <p className="text-[11px] text-gray-400">
                    {personaName} 今天打开了 {dayData.monitorUserCount} 次你的手机监控页面，查看了你的位置、使用时长等信息
                  </p>
                </div>
              )}

              {/* Rich Event Timeline */}
              <div className="bg-white rounded-3xl p-5 shadow-sm">
                <p className="text-[14px] text-gray-700 mb-3">
                  <span className="text-amber-500">✦</span> 今日事件时间线
                </p>
                {/* Filter pills */}
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {([
                    ["all", "全部"],
                    ["unlock", "解锁"],
                    ["lock", "锁定"],
                    ["call_in", "来电"],
                    ["call_out", "去电"],
                    ["payment", "支出"],
                    ["charge_start", "充电"],
                    ["app_open", "应用"],
                    ["monitor_user", "监控"],
                  ] as [typeof eventFilter, string][]).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setEventFilter(key)}
                      className={`px-2.5 py-1 rounded-full text-[11px] transition-colors ${
                        eventFilter === key
                          ? "bg-green-500 text-white"
                          : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="space-y-1 max-h-[400px] overflow-y-auto">
                  {filteredEvents.slice(0, 30).map((evt, i) => (
                    <div key={i} className={`flex items-center gap-3 p-2.5 rounded-xl ${getEventColor(evt.type)}`}>
                      <span className="text-[12px] text-gray-400 w-10 shrink-0">{evt.time}</span>
                      <div className="shrink-0">{getEventIcon(evt.type)}</div>
                      <span className="text-[12px] text-gray-600 flex-1 truncate">{getEventText(evt, personaName)}</span>
                    </div>
                  ))}
                  {filteredEvents.length === 0 && (
                    <p className="text-[13px] text-gray-400 text-center py-4">无相关记录</p>
                  )}
                  {filteredEvents.length > 30 && (
                    <p className="text-[11px] text-gray-400 text-center py-2">还有 {filteredEvents.length - 30} 条记录...</p>
                  )}
                </div>
              </div>

              <button onClick={() => setCurrentPage(2)} className="w-full py-3 bg-white rounded-2xl shadow-sm flex items-center justify-center gap-2 text-[14px] text-green-600 active:scale-[0.98] transition-transform">
                自动报备设置 <ChevronRight size={18} />
              </button>
            </motion.div>
          )}

          {/* ==================== PAGE 2: Auto Notify Settings ==================== */}
          {currentPage === 2 && (
            <motion.div key="notif" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.2 }} className="p-4 space-y-3 pb-8">
              <div className="bg-gradient-to-r from-green-50 to-green-100 rounded-2xl px-4 py-3 mb-2">
                <p className="text-[13px] text-green-700">
                  已开启 <span className="text-[16px]">{Object.values(notifToggles).filter(Boolean).length}</span> 项自动报备
                  {Object.values(notifToggles).some(Boolean) && " · 将在聊天中推送系统消息"}
                </p>
              </div>

              {defaultNotifSettings.map((setting) => (
                <div key={setting.key} className="bg-white rounded-2xl px-5 py-4 shadow-sm flex items-center justify-between">
                  <div className="flex-1 mr-4">
                    <p className="text-[15px] text-gray-900">{setting.label}</p>
                    {setting.sublabel && <p className="text-[12px] text-gray-400 mt-1">{setting.sublabel}</p>}
                  </div>
                  <button
                    onClick={() => {
                      const wasOff = !notifToggles[setting.key];
                      const hadAnyBefore = Object.values(notifToggles).some(Boolean);
                      handleToggle(setting.key);

                      // Always show toggle feedback toast
                      if (notifToastTimer.current) clearTimeout(notifToastTimer.current);
                      setNotifToast(wasOff ? "已开启自动报备" : "已关闭自动报备");
                      notifToastTimer.current = setTimeout(() => setNotifToast(null), 2000);
                      
                      if (wasOff) {
                        if (!hadAnyBefore && onHiddenNotify) {
                          onHiddenNotify(
                            `[System: PHONE MONITORING ACTIVATED]\n` +
                            `The user has enabled 「手机监控」(Phone Monitor) on YOUR device.\n` +
                            `They can now see: your phone screen time, unlock frequency, current location, WiFi connections, charging status, and lock/unlock events.\n` +
                            `You are NOT immediately aware of this — but you may gradually discover it (e.g., the user mentions something they shouldn't know, or you notice monitoring notifications in the chat).\n` +
                            `When you DO discover it, react naturally based on your personality:\n` +
                            `- Jealous/clingy type: might find it sweet or set up mutual monitoring\n` +
                            `- Private/independent type: might be angry or confrontational\n` +
                            `- Playful type: might tease about being possessive\n` +
                            `- Submissive type: might accept it quietly\n` +
                            `This is background context. Do NOT mention it unprompted right now.`
                          );
                        }
                        if (onNotify) {
                          const msg = generateNotification(personaName, traits, { [setting.key]: true });
                          if (msg) {
                            setTimeout(() => onNotify(msg), 800);
                          }
                        }
                      }
                    }}
                    className={`relative w-[52px] h-[31px] rounded-full transition-colors duration-200 ${
                      notifToggles[setting.key] ? "bg-green-500" : "bg-gray-300"
                    }`}
                  >
                    <div className={`absolute top-[2px] w-[27px] h-[27px] rounded-full bg-white shadow-md transition-transform duration-200 ${
                      notifToggles[setting.key] ? "translate-x-[23px]" : "translate-x-[2px]"
                    }`} />
                  </button>
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Notification toast overlay */}
      <AnimatePresence>
        {notifToast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="absolute bottom-20 left-1/2 -translate-x-1/2 bg-gray-800/90 text-white text-[13px] px-4 py-2.5 rounded-full shadow-lg z-50 whitespace-nowrap backdrop-blur-sm"
          >
            {notifToast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom page dots */}
      <div className="shrink-0 bg-white/80 backdrop-blur-xl border-t border-gray-100 py-3 flex items-center justify-center gap-2">
        {[0, 1, 2].map(i => (
          <button
            key={i}
            onClick={() => setCurrentPage(i)}
            className={`w-2 h-2 rounded-full transition-all duration-200 ${i === currentPage ? "bg-green-500 w-5" : "bg-gray-300"}`}
          />
        ))}
      </div>
    </motion.div>
  );
};

// ==================== Background Notification Hook ====================

export function usePhoneMonitorNotifications(
  personaId: string,
  personaName: string,
  personaDesc: string,
  personaGender?: string,
  personaCity?: string,
  onNotify?: (text: string) => void,
  suppress?: boolean
) {
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastNotifRef = useRef<number>(0);
  const suppressRef = useRef(suppress);
  suppressRef.current = suppress;

  useEffect(() => {
    if (!onNotify) return;

    const traits = parsePersonaTraits(personaDesc, personaGender, personaCity);

    const tick = () => {
      // Suppress during calls and offline mode — only report in normal text chat
      if (suppressRef.current) return;

      const toggles = getNotifToggles(personaId);
      const hasAny = Object.values(toggles).some(Boolean);
      if (!hasAny) return;

      const now = Date.now();
      if (now - lastNotifRef.current < 45000) return;

      if (Math.random() > 0.3) return;

      const msg = generateNotification(personaName, traits, toggles);
      if (msg) {
        lastNotifRef.current = now;
        onNotify(msg);
      }
    };

    timerRef.current = setInterval(tick, 30000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [personaId, personaName, personaDesc, personaGender, personaCity, onNotify]);
}

// ==================== Reverse Monitoring (Char -> User) ====================

export const REVERSE_MONITOR_PREFIX = "phone_monitor_reverse_";

export function isReverseMonitorActive(personaId: string): boolean {
  try {
    return localStorage.getItem(REVERSE_MONITOR_PREFIX + personaId) === "true";
  } catch { return false; }
}

export function setReverseMonitor(personaId: string, active: boolean) {
  localStorage.setItem(REVERSE_MONITOR_PREFIX + personaId, active ? "true" : "false");
}

/** Generate a reverse notification fallback (hardcoded, used when no API config) */
function generateReverseNotificationFallback(
  personaName: string,
  userName: string,
  userDesc?: string
): string {
  const now = new Date();
  const hour = now.getHours();
  const timeStr = `${hour.toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
  const userTraits = parsePersonaTraits(userDesc || "", undefined, undefined);

  const isLateNight = hour >= 23 || hour < 5;
  const isMorning = hour >= 6 && hour < 9;
  const isWorkHours = hour >= 9 && hour < 18;

  const pool: string[] = [];

  pool.push(
    `📱 ${personaName} 提醒你：你刚解锁了手机哦`,
    `📱 ${personaName}: 又在玩手机？🤨`,
    `📱 ${personaName} 注意到你已经看了 ${Math.floor(Math.random() * 30 + 10)} 分钟手机了`,
  );

  if (isLateNight) {
    pool.push(
      `🌙 ${personaName}: 都 ${timeStr} 了！还不睡觉？？`,
      `🌙 ${personaName}: 你熬夜被我发现了，快去睡！`,
      `🌙 ${personaName}: 这么晚还在玩手机……在想我吗？`,
      `🌙 ${personaName}: 凌晨了还在看手机，眼睛会坏的`,
      `🌙 ${personaName}: 深夜解锁手机，是在偷偷聊天？🧐`,
    );
  }

  if (isMorning) {
    pool.push(
      `☀️ ${personaName}: 早上好～你醒了？`,
      `☀️ ${personaName}: 一大早就玩手机，先去吃早餐！`,
    );
  }

  if (isWorkHours) {
    pool.push(
      `📱 ${personaName}: 上班时间怎么在看手机？摸鱼被我抓到了`,
      `📱 ${personaName}: 好好工作/学习！别偷偷玩手机`,
    );
  }

  if (userTraits.archetype === "student") {
    pool.push(
      `📱 ${personaName}: 上课不好好听讲，在看手机？`,
      `📱 ${personaName}: 图书馆里别玩手机了！`,
    );
  } else if (userTraits.archetype === "gamer" || userTraits.archetype === "homebody") {
    pool.push(
      `📱 ${personaName}: 又在打游戏吧？记得喝水`,
      `📱 ${personaName}: 今天出门了吗？别一直宅着`,
    );
  }

  const fakeWifis = ["Starbucks-WiFi", "ChinaNet-Free", "McDonald's_WiFi", "Hotel-Guest"];
  pool.push(
    `📶 ${personaName}: 你连上了「${fakeWifis[Math.floor(Math.random() * fakeWifis.length)]}」？你在哪？`,
    `📍 ${personaName}: 你的位置变了……去哪里了？不告诉我吗？`,
  );

  pool.push(
    `📱 ${personaName}: 是在跟谁聊天？让我看看👀`,
    `📱 ${personaName}: 手机屏幕使用 ${Math.floor(Math.random() * 3 + 2)} 小时了，有在想我吗？`,
    `📱 ${personaName}: 怎么突然静音了？有什么不能让我知道的？`,
  );

  return pool[Math.floor(Math.random() * pool.length)];
}

/** AI-based reverse notification generation — generates messages in the character's voice */
async function generateReverseNotificationAI(
  personaName: string,
  personaDesc: string,
  personaGender: string | undefined,
  personaScenario: string | undefined,
  personaFirstMessage: string | undefined,
  userName: string,
  userDesc: string | undefined,
  recentMessagesContext: string | undefined,
): Promise<string | null> {
  const config = getActiveConfig();
  if (!config || !config.apiKey) return null;

  const now = new Date();
  const hour = now.getHours();
  const timeStr = `${hour.toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
  const isLateNight = hour >= 23 || hour < 5;
  const isMorning = hour >= 6 && hour < 9;
  const isWorkHours = hour >= 9 && hour < 18;

  let timeContext = "现在是白天";
  if (isLateNight) timeContext = "现在是深夜/凌晨，对方还在玩手机";
  else if (isMorning) timeContext = "现在是早上";
  else if (isWorkHours) timeContext = "现在是工作/上课时间";

  const scenarioStr = personaScenario ? `\nScenario: ${personaScenario}` : "";
  const firstMsgStr = personaFirstMessage ? `\nCharacter's typical opening: ${personaFirstMessage.substring(0, 200)}` : "";
  const recentStr = recentMessagesContext ? `\nRecent conversation:\n${recentMessagesContext}` : "";

  const prompt = `你在扮演一个角色，这个角色开启了对方的手机监控（查岗功能），现在要生成一条这个角色发给对方的查岗消息。

=== 角色资料（必须严格遵守） ===
角色名: ${personaName}
角色描述:
${personaDesc}${scenarioStr}${firstMsgStr}
性别: ${personaGender || "未知"}
对方名字: ${userName}
${userDesc ? `对方描述: ${userDesc}` : ""}${recentStr}

=== 当前情境 ===
当前时间: ${timeStr}
${timeContext}

=== 核心要求 ===
1. 你必须完全以「${personaName}」的口吻、性格、说话方式来写这条消息
2. 消息内容是关于查岗/监控对方手机的（比如：发现对方在玩手机、位置变化、连了陌生WiFi、深夜不睡、跟谁聊天等）
3. 语气和用词必须100%符合角色人设（傲娇的就要傲娇、温柔的就温柔、毒舌的就毒舌、可爱的就可爱）
4. 如果角色描述中有特定的口癖、语气词、说话习惯，必须体现出来
5. 消息要简短，像微信聊天一样自然，一两句话即可
6. 如果有最近的对话上下文，消息可以适当关联

随机种子: ${Math.floor(Math.random() * 10000)}

直接输出消息文本，不要加引号，不要解释，不要markdown。用一个合适的emoji开头。`;

  try {
    const base = normalizeBaseUrl(config.baseUrl);
    const chatUrl = base.endsWith('/v1') ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
    await waitForRateSlot();
    const response = await apiFetch(chatUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: "system", content: `你是「${personaName}」，正在通过手机监控功能查看对方（${userName}）的手机使用情况。你必须完全以角色的性格、口吻和说话方式来发送一条简短的查岗消息。严格遵守角色人设，不要使用任何不符合角色性格的语气。` },
          { role: "user", content: prompt }
        ],
        temperature: 0.85,
        max_tokens: 150,
      }),
    }, 15000);

    if (!response.ok) return null;
    const json = await response.json();
    const text = (json.choices?.[0]?.message?.content || "").trim();
    if (!text || text.length > 200) return null;
    // Clean up any quotes or markdown the model might add
    return text.replace(/^["'「]|["'」]$/g, "").replace(/^```[\s\S]*```$/g, "").trim();
  } catch {
    return null;
  }
}

/** Hook: periodically sends reverse monitoring messages when char has monitoring enabled */
export function useReverseMonitorNotifications(
  personaId: string,
  personaName: string,
  isMonitoredByChar: boolean,
  userName: string,
  userDesc?: string,
  onNotify?: (text: string) => void,
  personaDesc?: string,
  personaGender?: string,
  personaScenario?: string,
  personaFirstMessage?: string,
  recentMessagesContext?: string,
  suppress?: boolean,
) {
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastNotifRef = useRef<number>(0);
  const aiPendingRef = useRef(false);
  const suppressRef = useRef(suppress);
  suppressRef.current = suppress;
  // Refs for latest values so the interval always uses fresh data
  const personaDescRef = useRef(personaDesc);
  personaDescRef.current = personaDesc;
  const personaGenderRef = useRef(personaGender);
  personaGenderRef.current = personaGender;
  const personaScenarioRef = useRef(personaScenario);
  personaScenarioRef.current = personaScenario;
  const personaFirstMessageRef = useRef(personaFirstMessage);
  personaFirstMessageRef.current = personaFirstMessage;
  const recentMessagesContextRef = useRef(recentMessagesContext);
  recentMessagesContextRef.current = recentMessagesContext;

  useEffect(() => {
    if (!onNotify || !isMonitoredByChar) return;

    const tick = () => {
      // Suppress during calls and offline mode
      if (suppressRef.current) return;
      const now = Date.now();
      if (now - lastNotifRef.current < 60000) return;
      if (Math.random() > 0.25) return;
      if (aiPendingRef.current) return;

      // Try AI generation first, fall back to hardcoded
      const curPersonaDesc = personaDescRef.current;
      if (curPersonaDesc) {
        aiPendingRef.current = true;
        generateReverseNotificationAI(
          personaName,
          curPersonaDesc,
          personaGenderRef.current,
          personaScenarioRef.current,
          personaFirstMessageRef.current,
          userName,
          userDesc,
          recentMessagesContextRef.current,
        ).then(aiMsg => {
          aiPendingRef.current = false;
          const msg = aiMsg || generateReverseNotificationFallback(personaName, userName, userDesc);
          lastNotifRef.current = Date.now();
          onNotify(msg);
        }).catch(() => {
          aiPendingRef.current = false;
          const msg = generateReverseNotificationFallback(personaName, userName, userDesc);
          lastNotifRef.current = Date.now();
          onNotify(msg);
        });
      } else {
        const msg = generateReverseNotificationFallback(personaName, userName, userDesc);
        lastNotifRef.current = now;
        onNotify(msg);
      }
    };

    timerRef.current = setInterval(tick, 40000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [personaId, personaName, isMonitoredByChar, userName, userDesc, onNotify]);
}
