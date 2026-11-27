export const frequencies = ["daily", "weekly", "fortnightly", "monthly"] as const;
export type Frequency = typeof frequencies[number];
export type Family = "ious" | "cards" | "deadlines" | "scheduled";
export type Timing = { enabled: boolean; frequency: Frequency; time: string; anchor: string; weekday: number; day: number; leads: number[] };
export type Preferences = Record<Family, Timing> & { paused: boolean };
export function dateKey(date: Date) {
    return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
}
export function defaults(now = new Date()): Preferences {
    const timing: Timing = {enabled: false, frequency: "weekly", time: "09:00", anchor: dateKey(now), weekday: 1, day: 1, leads: [0]};
    return {paused: false, ious: {...timing}, cards: {...timing}, deadlines: {...timing}, scheduled: {...timing}};
}
export function occurrences(timing: Timing, now: Date, days = 60) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timing.time)) return [];
    const [hours, minutes] = timing.time.split(":").map(Number);
    const [year, month, day] = timing.anchor.split("-").map(Number);
    const anchor = new Date(year, month-1, day);
    anchor.setDate(anchor.getDate() + (timing.weekday - anchor.getDay() + 7) % 7);
    const serial = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
    const dates: Date[] = [];
    for (let offset = 0; offset <= days; offset++) {
        const date = new Date(now.getFullYear(), now.getMonth(), now.getDate()+offset, hours, minutes);
        if (date <= now) continue;
        const interval = serial(date) - serial(anchor);
        const last = new Date(date.getFullYear(), date.getMonth()+1, 0).getDate();
        if (timing.frequency === "daily" || (timing.frequency === "weekly" && date.getDay() === timing.weekday)
            || (timing.frequency === "fortnightly" && interval >= 0 && interval % 14 === 0)
            || (timing.frequency === "monthly" && date.getDate() === Math.min(timing.day, last))) dates.push(date);
    }
    return dates;
}
