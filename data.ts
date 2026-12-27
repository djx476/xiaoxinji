import { Moment, Persona, UserMask, Message } from "./types";

export const INITIAL_MOMENTS: Moment[] = [];

export const INITIAL_PERSONAS: Persona[] = [];

export const INITIAL_USER_MASKS: UserMask[] = [
    {
        id: "main",
        nickname: "Ruiya",
        avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=200&fit=crop",
        wechatId: "ruiya_001",
        desc: "Default self"
    },
    {
        id: "alter",
        nickname: "Shadow",
        avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=200&h=200&fit=crop",
        wechatId: "shadow_walker",
        desc: "Mysterious persona"
    }
];

export const INITIAL_MESSAGES: Record<string, Message[]> = {};

export const INITIAL_ACTIVE_CHATS: Record<string, string[]> = {
    "main": [],
    "alter": [] 
};
