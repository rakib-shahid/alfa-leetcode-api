import { Request, Response } from "express";
import { exec } from "child_process";
import path from "path";
import fs from "fs/promises";
import fetch from "node-fetch";
import { timingSafeEqual } from "crypto";

const COOKIE_PATH = path.join(__dirname, "../../.data/leetcode_cookies.json");
const SCRIPT_PATH = path.join(__dirname, "../../.venv/bin/python");
const PY_SCRIPT = path.join(__dirname, "../../lc_cookie.py");

type LeetCodeResponse = {
    data: {
        submissionDetails: {
            id: string;
            code: string;
            timestamp: string;
        } | null;
    };
};

async function readCookies(): Promise<{ LEETCODE_SESSION: string; csrftoken: string }> {
    const content = await fs.readFile(COOKIE_PATH, "utf-8");
    return JSON.parse(content);
}

function runCookieScript(): Promise<void> {
    return new Promise((resolve, reject) => {
        exec(`"${SCRIPT_PATH}" "${PY_SCRIPT}"`, { timeout: 180_000 }, (err, stdout, stderr) => {
            if (err) {
                console.error("Error refreshing cookies:", stderr || err.message);
                return reject(err);
            }
            console.log("Python script output:", stdout);
            resolve();
        });
    });
}

// One login at a time, at most once per cooldown, so callers can't hammer the GitHub/LeetCode login.
const REFRESH_COOLDOWN_MS = 10 * 60 * 1000;
let refreshing: Promise<void> | null = null;
let lastRefresh = 0;
async function refreshCookies(): Promise<boolean> {
    if (refreshing) { await refreshing; return true; }
    if (Date.now() - lastRefresh < REFRESH_COOLDOWN_MS) return false;
    lastRefresh = Date.now();
    refreshing = runCookieScript().finally(() => { refreshing = null; });
    await refreshing;
    return true;
}

function authorized(req: Request): boolean {
    const key = process.env.INTERNAL_API_KEY;
    const given = req.get("x-internal-key");
    if (!key || !given) return false;
    const a = Buffer.from(given), b = Buffer.from(key);
    return a.length === b.length && timingSafeEqual(a, b);
}

async function fetchCode(cookies: { LEETCODE_SESSION: string; csrftoken: string }, submissionId: number): Promise<LeetCodeResponse> {
    const res = await fetch("https://leetcode.com/graphql", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-csrftoken": cookies.csrftoken,
            "cookie": `LEETCODE_SESSION=${cookies.LEETCODE_SESSION}; csrftoken=${cookies.csrftoken}`,
        },
        body: JSON.stringify({
            operationName: "submissionDetails",
            variables: { submissionId },
            query: `query submissionDetails($submissionId: Int!) {
                submissionDetails(submissionId: $submissionId) {
                  id
                  code
                  timestamp
                }
              }`
            ,
        }),
    });

    return res.json() as Promise<LeetCodeResponse>;
}

export const scrapeSubmission = async (req: Request, res: Response) => {
    if (!authorized(req)) return res.status(401).json({ success: false, error: "unauthorized" });
    const submissionId = Number(req.params.id);
    if (!Number.isSafeInteger(submissionId) || submissionId <= 0) {
        return res.status(400).json({ success: false, error: "invalid submission id" });
    }

    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const cookies = await readCookies();
            // console.log("Sending GraphQL variables:", { submissionId });
            const result = await fetchCode(cookies, submissionId);
            // console.log(`Attempt ${attempt}:`, JSON.stringify(result, null, 2));

            if (result.data.submissionDetails !== null) {
                return res.json({ success: true, ...result.data.submissionDetails });

            }

            console.warn(`Attempt ${attempt}: submissionDetails is null — refreshing cookies...`);
            if (!(await refreshCookies())) break; // in cooldown: a fresh login wouldn't help yet
            continue;

        } catch (err: any) {
            console.error(`Attempt ${attempt} failed:`, err.message || err);
        }
    }

    return res.status(400).json({
        success: false,
        error: "Failed to fetch submissionDetails after 3 attempts.",
    });
};
