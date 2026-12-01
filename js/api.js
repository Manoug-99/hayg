// js/api.js
const SUPABASE_URL = 'https://knacmotvgkssgnjrpamh.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtuYWNtb3R2Z2tzc2duanJwYW1oIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc0NzMxODUsImV4cCI6MjA5MzA0OTE4NX0.AJO277T-JoGWkhG4OIHOzpC0sbZagiHTtUQQuulPfaU';

let sb_api = null;
let current_api_user = null;

try {
    if (window.supabase) {
        sb_api = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
} catch (err) {
    console.error('Supabase initialization error in API:', err);
}

// --- GLOBAL TOAST SYSTEM ---
window.showToast = function (message, type = 'success', duration = null, showIcon = true) {
    // If streak notification, show the interactive streak overlay animation
    if (type === 'streak') {
        const match = typeof message === 'string' ? message.match(/\d+/) : null;
        const count = match ? parseInt(match[0], 10) : (typeof message === 'number' ? message : 1);
        if (window.showStreakAnimation) {
            window.showStreakAnimation(count);
            return;
        }
    }

    // Dismiss keyboard on mobile to prevent overlap with toasts
    const nativeInput = document.getElementById('native-keyboard-input');
    if (nativeInput) nativeInput.blur();
    if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
    }

    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const toastSvgIcons = {
        success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/></svg>`,
        error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>`,
        warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`
    };

    if (showIcon) {
        if (type === 'streak') {
            const iconNode = document.createElement('img');
            iconNode.src = 'pics/streaks/fire-static.svg';
            iconNode.alt = '';
            iconNode.setAttribute('aria-hidden', 'true');
            iconNode.className = 'toast-streak-icon';
            toast.appendChild(iconNode);
        } else {
            const iconNode = document.createElement('span');
            iconNode.className = `toast-icon toast-icon-${type}`;
            iconNode.setAttribute('aria-hidden', 'true');
            iconNode.innerHTML = toastSvgIcons[type] || toastSvgIcons.success;
            toast.appendChild(iconNode);
        }
    }

    const textNode = document.createElement('span');
    textNode.textContent = String(message ?? '');

    toast.appendChild(textNode);

    container.appendChild(toast);

    // Trigger reflow
    void toast.offsetWidth;
    toast.classList.add('show');

    const defaultDuration = type === 'warning' ? 10000 : 3500;
    const finalDuration = duration !== null ? duration : defaultDuration;

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, finalDuration);
};

window.HaygAPI = {
    getClient: () => sb_api,

    async getCurrentUser() {
        if (!sb_api) return null;
        if (current_api_user) return current_api_user;
        try {
            const { data: { session } } = await sb_api.auth.getSession();
            current_api_user = session?.user || null;
            return current_api_user;
        } catch (err) {
            console.error(err);
            return null;
        }
    },

    async updateScore(gameName, score, roundId = null) {
        if (gameName === 'spelling') {
            if (!sb_api || !roundId) return false;
            const user = await this.getCurrentUser();
            if (!user) return false;

            try {
                const { data, error } = await sb_api.rpc('award_spelling_daily_xp_round', {
                    p_round_id: roundId,
                    p_score: score
                });
                if (error) {
                    console.error('Could not award spelling-game XP:', error);
                    return false;
                }

                const award = Array.isArray(data) ? data[0] : data;
                if (!award?.xp_awarded) return false;

                const previousTotalScore = Number(award.previous_total_score) || 0;
                const newTotalScore = Number(award.total_score) || 0;
                const newStreak = Number(award.streak_count) || 0;
                if (window.showXpAnimation && score > 0) {
                    window.showXpAnimation(score);
                } else if (window.showToast && score > 0) {
                    window.showToast(`+${score} Նիշ`, 'success', null, false);
                }
                if (window.updateDashboardUI) {
                    window.updateDashboardUI(true);
                }

                const streakIncreased = Boolean(award.streak_increased);
                if (streakIncreased && newStreak > 0) {
                    setTimeout(() => {
                        if (window.showStreakAnimation) {
                            window.showStreakAnimation(newStreak);
                        } else if (window.showToast) {
                            window.showToast(`${newStreak} Օրուայ Շարք`, 'streak');
                        }
                    }, 800);
                }

                if (window.getRankDetails) {
                    const oldRankDetails = window.getRankDetails(previousTotalScore);
                    const newRankDetails = window.getRankDetails(newTotalScore);
                    if (newRankDetails.current.name !== oldRankDetails.current.name) {
                        const rankDelay = streakIncreased ? 2800 : 1200;
                        setTimeout(() => {
                            if (window.showRankUpAnimation) {
                                window.showRankUpAnimation(
                                    newRankDetails.current.name,
                                    newRankDetails.current.badge
                                );
                            }
                        }, rankDelay);
                    }
                }
                return true;
            } catch (error) {
                console.error('Spelling-game XP API error:', error);
                return false;
            }
        }

        // Show XP animation for the game for ALL players (including guests)
        if (window.showXpAnimation && score > 0) {
            window.showXpAnimation(score);
        } else if (window.showToast && score > 0) {
            window.showToast(`+${score} Նիշ`, 'success', null, false);
        }

        if (!sb_api) return null;
        const user = await this.getCurrentUser();
        if (!user) return null; // Must be logged in to save score to database

        try {
            // Get current profile
            const { data: profile, error: fetchError } = await sb_api
                .from('profiles')
                .select('*')
                .eq('id', user.id)
                .single();

            let existingProfile = profile || {};

            // Streak Logic
            const today = new Date().toISOString().split('T')[0];
            let newStreak = existingProfile.streak_count || 0;

            if (existingProfile.last_active_date) {
                const lastActive = new Date(existingProfile.last_active_date);
                const currentDate = new Date(today);
                const diffTime = Math.abs(currentDate - lastActive);
                const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

                if (diffDays === 1) {
                    newStreak += 1;
                } else if (diffDays > 1) {
                    newStreak = 1; // reset streak if missed a day
                }
            } else {
                newStreak = 1;
            }

            // Score Logic
            const scoreColumn = `${gameName}_score`;
            const currentTotalGameScore = existingProfile[scoreColumn] || 0;
            let newTotalScore = (existingProfile.total_score || 0) + score; // Accumulate XP

            let updates = {
                ...existingProfile,
                id: user.id, // Ensure ID is present for upsert
                full_name: existingProfile.full_name || user.user_metadata?.full_name || 'Անանուն',
                last_active_date: today,
                streak_count: newStreak,
                total_score: newTotalScore,
                [scoreColumn]: currentTotalGameScore + score
            };

            // Update database using upsert so missing profiles are created
            const { error: updateError } = await sb_api
                .from('profiles')
                .upsert(updates);

            if (updateError) {
                console.error('Error updating profile:', updateError);
                return false;
            } else {
                if (window.updateDashboardUI) {
                    window.updateDashboardUI(true);
                }

                // Show fire animation overlay if this is the first play of the day
                if (existingProfile.last_active_date !== today && newStreak > 0) {
                    setTimeout(() => {
                        if (window.showStreakAnimation) {
                            window.showStreakAnimation(newStreak);
                        } else if (window.showToast) {
                            window.showToast(`${newStreak} Օրուայ Շարք`, 'streak');
                        }
                    }, 800);
                }

                // Check for Rank Promotion
                if (window.getRankDetails) {
                    const oldRankDetails = window.getRankDetails(existingProfile.total_score || 0);
                    const newRankDetails = window.getRankDetails(newTotalScore);

                    // Trigger if the name changed (promotion)
                    if (newRankDetails.current.name !== oldRankDetails.current.name) {
                        const rankDelay = (existingProfile.last_active_date !== today && newStreak > 0) ? 2800 : 1200;
                        setTimeout(() => {
                            if (window.showRankUpAnimation) {
                                window.showRankUpAnimation(
                                    newRankDetails.current.name,
                                    newRankDetails.current.badge
                                );
                            }
                        }, rankDelay);
                    }
                }
                return true;
            }

        } catch (err) {
            console.error('API Error:', err);
            return false;
        }
    },

    async getSpellingDailyXpStatus(reserveRound = false) {
        if (!sb_api) {
            throw new Error('Spelling daily XP service is unavailable because Supabase is not configured.');
        }

        const user = await this.getCurrentUser();
        if (!user) {
            return { authenticated: false, eligible: false, gamesPlayed: 0, gamesRemaining: 0 };
        }

        const { data, error } = await sb_api.rpc('use_spelling_daily_xp_round', {
            p_reserve: reserveRound
        });
        if (error) {
            console.error('Could not check spelling-game daily XP limit:', error);
            throw error;
        }

        const status = Array.isArray(data) ? data[0] : data;
        if (!status || typeof status.xp_eligible !== 'boolean') {
            throw new Error('Spelling daily XP service returned an invalid response.');
        }

        const gamesPlayed = Number(status.games_played);
        const gamesRemaining = Number(status.games_remaining);
        if (!Number.isInteger(gamesPlayed) || gamesPlayed < 0 ||
            !Number.isInteger(gamesRemaining) || gamesRemaining < 0 ||
            (reserveRound && status.xp_eligible && typeof status.xp_round_id !== 'string')) {
            throw new Error('Spelling daily XP service returned invalid usage data.');
        }

        return {
            authenticated: true,
            eligible: status.xp_eligible,
            gamesPlayed,
            gamesRemaining,
            roundId: status.xp_round_id || null
        };
    },

    async getPersonalBest(gameName, metric = 'score') {
        if (!sb_api || !/^[a-z0-9_]+$/.test(gameName)) return null;
        const user = await this.getCurrentUser();
        if (!user) return null;

        if (metric !== 'score' && metric !== 'speed') {
            throw new Error(`Unsupported personal-best metric: ${metric}.`);
        }
        const column = `${gameName}_best_${metric}`;
        const { data, error } = await sb_api
            .from('profiles')
            .select(column)
            .eq('id', user.id)
            .single();
        if (error) {
            console.error('Error fetching personal best:', error);
            throw error;
        }
        return data?.[column] || 0;
    },

    async updatePersonalBest(gameName, score, metric = 'score') {
        if (!sb_api || !/^[a-z0-9_]+$/.test(gameName) || !Number.isInteger(score) || score < 0) return null;
        const user = await this.getCurrentUser();
        if (!user) return null;

        if (metric !== 'score' && metric !== 'speed') {
            throw new Error(`Unsupported personal-best metric: ${metric}.`);
        }
        const column = `${gameName}_best_${metric}`;
        const { error: profileError } = await sb_api
            .from('profiles')
            .upsert({
                id: user.id,
                full_name: user.user_metadata?.full_name || 'Անանուն'
            }, { onConflict: 'id', ignoreDuplicates: true });
        if (profileError) {
            console.error('Error ensuring profile exists for personal best:', profileError);
            throw profileError;
        }

        const { error } = await sb_api
            .from('profiles')
            .update({ [column]: score })
            .eq('id', user.id)
            .lt(column, score);
        if (error) {
            console.error('Error updating personal best:', error);
            throw error;
        }
        return this.getPersonalBest(gameName, metric);
    },

    async getLeaderboard(gameName = 'total', limit = 10, scoreType = 'overall') {
        if (!sb_api) return [];
        try {
            let scoreColumn;
            if (gameName === 'total') scoreColumn = 'total_score';
            else if (gameName === 'streak') scoreColumn = 'streak_count';
            else if (scoreType === 'overall') scoreColumn = `${gameName}_score`;
            else {
                const bestScoreColumns = {
                    hangman: { best: 'hangman_best_score' },
                    spelling: { best: 'spelling_best_score' },
                    typing: {
                        typing_60: 'typing_60_best_score',
                        typing_120: 'typing_120_best_score',
                        typing_300: 'typing_300_best_score',
                        typing_speed: 'typing_best_speed'
                    },
                    ztype: {
                        ztype_easy: 'ztype_easy_best_score',
                        ztype_medium: 'ztype_medium_best_score',
                        ztype_hard: 'ztype_hard_best_score'
                    }
                };
                scoreColumn = bestScoreColumns[gameName]?.[scoreType];
                if (!scoreColumn) {
                    throw new Error(`Unsupported leaderboard score option: ${gameName}/${scoreType}.`);
                }
            }

            let columns = 'id, full_name, total_score, streak_count, last_active_date';
            if (gameName !== 'total' && gameName !== 'streak') {
                columns += `, ${scoreColumn}`;
            }

            // If fetching streaks, fetch more so client can sort out stale streaks
            const fetchLimit = gameName === 'streak' ? 1000 : limit;

            let query = sb_api
                .from('profiles')
                .select(columns)
                .order(scoreColumn, { ascending: false });
            if (scoreType !== 'overall') query = query.gt(scoreColumn, 0);
            const { data, error } = await query.limit(fetchLimit);

            if (error) {
                console.error('Error fetching leaderboard:', error);
                return [];
            }

            // Map the data to a standard format
            return data.map(item => ({
                id: item.id,
                full_name: item.full_name,
                total_score: item.total_score,
                streak_count: item.streak_count,
                last_active_date: item.last_active_date,
                game_score: gameName !== 'total' ? item[scoreColumn] : item.total_score
            }));
        } catch (err) {
            console.error('Leaderboard API Error:', err);
            return [];
        }
    },

    async requireAuth() {
        if (!sb_api) return;
        const user = await this.getCurrentUser();
        if (!user) {
            if (window.showGuestOverlay) {
                window.showGuestOverlay();
            } else if (window.showToast) {
                window.showToast("Ուշադրութիւն. Կը խաղաք որպէս հիւր։ Ձեր նիշերը պիտի չպահուին մինչեւ որ հաշիւ ստեղծէք։", "warning");
            }
        }
    },

    async getWordleHints() {
        const DEFAULT_START_HINTS = 3;
        let currentHints = DEFAULT_START_HINTS;
        let user = null;

        if (sb_api) {
            user = await this.getCurrentUser();
            if (user) {
                try {
                    const { data: profile } = await sb_api
                        .from('profiles')
                        .select('wordle_hints')
                        .eq('id', user.id)
                        .single();
                    if (profile && profile.wordle_hints !== undefined && profile.wordle_hints !== null) {
                        currentHints = profile.wordle_hints;
                    }
                } catch (e) {
                    console.error('Error fetching profile hints:', e);
                }
            }
        }

        if (!user) {
            const savedHints = localStorage.getItem('wordle_hints');
            currentHints = savedHints !== null ? parseInt(savedHints, 10) : DEFAULT_START_HINTS;
            localStorage.setItem('wordle_hints', currentHints);
        }

        return Math.max(0, currentHints);
    },

    async consumeWordleHint() {
        let currentHints = await this.getWordleHints();
        if (currentHints <= 0) return 0;

        currentHints -= 1;

        localStorage.setItem('wordle_hints', currentHints);

        if (sb_api) {
            const user = await this.getCurrentUser();
            if (user) {
                try {
                    const { data: profile } = await sb_api
                        .from('profiles')
                        .select('*')
                        .eq('id', user.id)
                        .single();
                    if (profile) {
                        await sb_api.from('profiles').upsert({
                            ...profile,
                            id: user.id,
                            wordle_hints: currentHints
                        });
                    }
                } catch (e) {
                    console.error('Error updating consumed hint:', e);
                }
            }
        }

        return Math.max(0, currentHints);
    }
};

window.getRankDetails = function (xp) {
    const ranks = [
        { name: 'Պղինձ Գ', xp: 0, color: '#cd7f32', badge: 'pics/ranks/rank-bronze.svg' },
        { name: 'Պղինձ Բ', xp: 500, color: '#cd7f32', badge: 'pics/ranks/rank-bronze-b.svg' },
        { name: 'Պղինձ Ա', xp: 1000, color: '#cd7f32', badge: 'pics/ranks/rank-bronze-a.svg' },
        { name: 'Արծաթ Գ', xp: 2000, color: '#c0c0c0', badge: 'pics/ranks/rank-silver.svg' },
        { name: 'Արծաթ Բ', xp: 3500, color: '#c0c0c0', badge: 'pics/ranks/rank-silver-b.svg' },
        { name: 'Արծաթ Ա', xp: 5000, color: '#c0c0c0', badge: 'pics/ranks/rank-silver-a.svg' },
        { name: 'Ոսկի Գ', xp: 7500, color: '#ffd700', badge: 'pics/ranks/rank-gold.svg' },
        { name: 'Ոսկի Բ', xp: 10500, color: '#ffd700', badge: 'pics/ranks/rank-gold-b.svg' },
        { name: 'Ոսկի Ա', xp: 14000, color: '#ffd700', badge: 'pics/ranks/rank-gold-a.svg' },
        { name: 'Ադամանդ Գ', xp: 18500, color: '#00f2ff', badge: 'pics/ranks/rank-diamond.svg' },
        { name: 'Ադամանդ Բ', xp: 24000, color: '#00f2ff', badge: 'pics/ranks/rank-diamond-b.svg' },
        { name: 'Ադամանդ Ա', xp: 30000, color: '#00f2ff', badge: 'pics/ranks/rank-diamond-a.svg' },
        { name: 'Զմրուխտ Գ', xp: 40000, color: '#50c878', badge: 'pics/ranks/rank-emerald.svg' },
        { name: 'Զմրուխտ Բ', xp: 45000, color: '#50c878', badge: 'pics/ranks/rank-emerald-b.svg' },
        { name: 'Զմրուխտ Ա', xp: 50000, color: '#50c878', badge: 'pics/ranks/rank-emerald-a.svg' },
        { name: 'Սուտակ Գ', xp: 60000, color: '#922844', badge: 'pics/ranks/rank-pro.svg' },
        { name: 'Սուտակ Բ', xp: 70000, color: '#922844', badge: 'pics/ranks/rank-pro-b.svg' },
        { name: 'Սուտակ Ա', xp: 80000, color: '#922844', badge: 'pics/ranks/rank-pro-a.svg' },
        { name: 'Վարպետ', xp: 100000, color: '#A855F7', badge: 'pics/ranks/rank-master.svg' },
    ];

    let currentRank = ranks[0];
    let nextRank = ranks[1];
    let rankIndex = 0;

    for (let i = 0; i < ranks.length; i++) {
        if (xp >= ranks[i].xp) {
            currentRank = ranks[i];
            rankIndex = i;
        } else {
            break;
        }
    }

    if (rankIndex < ranks.length - 1) {
        nextRank = ranks[rankIndex + 1];
    } else {
        nextRank = currentRank; // Max rank achieved
    }

    const progressPercent = nextRank.xp > currentRank.xp ? ((xp - currentRank.xp) / (nextRank.xp - currentRank.xp)) * 100 : 100;

    return { current: currentRank, next: nextRank, progress: Math.max(0, Math.min(100, progressPercent)) };
};

// --- AUDIO EFFECTS FOR OVERLAYS (Zero-dependency Web Audio API) ---
let apiAudioContext = null;

function getApiAudioContext() {
    try {
        if (!apiAudioContext) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (AudioContextClass) {
                apiAudioContext = new AudioContextClass();
            }
        }
        if (apiAudioContext && apiAudioContext.state === 'suspended') {
            apiAudioContext.resume().catch(() => { });
        }
        return apiAudioContext;
    } catch (_) {
        return null;
    }
}

// Warm up AudioContext on early user gestures
if (typeof window !== 'undefined') {
    ['click', 'touchstart', 'keydown'].forEach(evt => {
        window.addEventListener(evt, () => {
            getApiAudioContext();
        }, { once: true, passive: true });
    });
}

function playRankUpSound() {
    try {
        const ctx = getApiAudioContext();
        if (!ctx) return;
        const now = ctx.currentTime;

        // Master gain for rank up
        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(0.35, now);
        masterGain.connect(ctx.destination);

        // 1. Ascending 6-note heroic fanfare arpeggio (C4, E4, G4, C5, E5, G5)
        const arpeggio = [
            { freq: 261.63, time: 0.00, dur: 0.12 }, // C4
            { freq: 329.63, time: 0.08, dur: 0.12 }, // E4
            { freq: 392.00, time: 0.16, dur: 0.12 }, // G4
            { freq: 523.25, time: 0.24, dur: 0.14 }, // C5
            { freq: 659.25, time: 0.32, dur: 0.15 }, // E5
            { freq: 783.99, time: 0.40, dur: 0.18 }  // G5
        ];

        arpeggio.forEach(note => {
            const osc = ctx.createOscillator();
            const noteGain = ctx.createGain();
            const noteStart = now + note.time;

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(note.freq, noteStart);

            noteGain.gain.setValueAtTime(0.001, noteStart);
            noteGain.gain.exponentialRampToValueAtTime(0.28, noteStart + 0.02);
            noteGain.gain.exponentialRampToValueAtTime(0.001, noteStart + note.dur);

            osc.connect(noteGain);
            noteGain.connect(masterGain);

            osc.start(noteStart);
            osc.stop(noteStart + note.dur);
        });

        // 2. Grand Triumphant Chord Hit at t = 0.50s (C major grand celebratory chord)
        const chordStart = now + 0.50;

        // Sub bass support for epic depth
        const bassOsc = ctx.createOscillator();
        const bassGain = ctx.createGain();
        bassOsc.type = 'sine';
        bassOsc.frequency.setValueAtTime(130.81, chordStart); // C3
        bassGain.gain.setValueAtTime(0.22, chordStart);
        bassGain.gain.exponentialRampToValueAtTime(0.001, chordStart + 0.75);
        bassOsc.connect(bassGain);
        bassGain.connect(masterGain);
        bassOsc.start(chordStart);
        bassOsc.stop(chordStart + 0.75);

        // Core celebratory chord voices (C4, G4, C5, E5)
        const chordFreqs = [261.63, 392.00, 523.25, 659.25];
        chordFreqs.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(freq, chordStart);

            g.gain.setValueAtTime(0.001, chordStart);
            g.gain.exponentialRampToValueAtTime(0.24, chordStart + 0.03);
            g.gain.exponentialRampToValueAtTime(0.001, chordStart + 0.85);

            osc.connect(g);
            g.connect(masterGain);

            osc.start(chordStart);
            osc.stop(chordStart + 0.85);
        });

        // 3. Shimmering Chime Sparkles (C6, E6, G6, C7 bell overtones)
        const chimeFreqs = [
            { freq: 1046.50, delay: 0.02, dur: 0.9 }, // C6
            { freq: 1318.51, delay: 0.06, dur: 1.0 }, // E6
            { freq: 1567.98, delay: 0.10, dur: 1.1 }, // G6
            { freq: 2093.00, delay: 0.14, dur: 1.2 }  // C7
        ];

        chimeFreqs.forEach(chime => {
            const cOsc = ctx.createOscillator();
            const cGain = ctx.createGain();
            const startTime = chordStart + chime.delay;

            cOsc.type = 'sine';
            cOsc.frequency.setValueAtTime(chime.freq, startTime);

            cGain.gain.setValueAtTime(0.001, startTime);
            cGain.gain.exponentialRampToValueAtTime(0.15, startTime + 0.02);
            cGain.gain.exponentialRampToValueAtTime(0.0001, startTime + chime.dur);

            cOsc.connect(cGain);
            cGain.connect(masterGain);

            cOsc.start(startTime);
            cOsc.stop(startTime + chime.dur);
        });

    } catch (err) {
        console.warn('Rank up audio playback error:', err);
    }
}

function playStreakSound() {
    try {
        const ctx = getApiAudioContext();
        if (!ctx) return;
        const now = ctx.currentTime;

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(0.35, now);
        masterGain.connect(ctx.destination);

        // 1. Fiery Whoosh / Ignition Sweep (noise burst + upward sweep)
        const noiseBufferSize = Math.floor(ctx.sampleRate * 0.22);
        const noiseBuffer = ctx.createBuffer(1, noiseBufferSize, ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < noiseBufferSize; i++) {
            output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (noiseBufferSize * 0.35));
        }

        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(260, now);
        filter.frequency.exponentialRampToValueAtTime(1400, now + 0.20);
        filter.Q.setValueAtTime(2.5, now);

        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.001, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.25, now + 0.04);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

        noiseSrc.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(masterGain);

        noiseSrc.start(now);
        noiseSrc.stop(now + 0.22);

        // 2. Rising Dynamic Flame Power Bursts
        // Burst 1 (t = 0.06s)
        const b1Osc = ctx.createOscillator();
        const b1Gain = ctx.createGain();
        b1Osc.type = 'triangle';
        b1Osc.frequency.setValueAtTime(220, now + 0.06); // A3
        b1Gain.gain.setValueAtTime(0.001, now + 0.06);
        b1Gain.gain.exponentialRampToValueAtTime(0.25, now + 0.08);
        b1Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        b1Osc.connect(b1Gain);
        b1Gain.connect(masterGain);
        b1Osc.start(now + 0.06);
        b1Osc.stop(now + 0.18);

        // Burst 2 (t = 0.16s)
        const b2Osc = ctx.createOscillator();
        const b2Gain = ctx.createGain();
        b2Osc.type = 'triangle';
        b2Osc.frequency.setValueAtTime(329.63, now + 0.16); // E4
        b2Gain.gain.setValueAtTime(0.001, now + 0.16);
        b2Gain.gain.exponentialRampToValueAtTime(0.28, now + 0.18);
        b2Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        b2Osc.connect(b2Gain);
        b2Gain.connect(masterGain);
        b2Osc.start(now + 0.16);
        b2Osc.stop(now + 0.28);

        // Burst 3: Big Resonant Blaze Chord (t = 0.26s)
        const blazeStart = now + 0.26;
        const blazeFreqs = [
            { freq: 220.00, type: 'sine', dur: 0.65, gain: 0.24 },     // A3 bass warmth
            { freq: 440.00, type: 'triangle', dur: 0.70, gain: 0.26 }, // A4
            { freq: 554.37, type: 'triangle', dur: 0.75, gain: 0.26 }, // C#5
            { freq: 659.25, type: 'sine', dur: 0.80, gain: 0.24 },     // E5
            { freq: 880.00, type: 'triangle', dur: 0.85, gain: 0.22 }  // A5
        ];

        blazeFreqs.forEach(voice => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = voice.type;
            osc.frequency.setValueAtTime(voice.freq, blazeStart);

            g.gain.setValueAtTime(0.001, blazeStart);
            g.gain.exponentialRampToValueAtTime(voice.gain, blazeStart + 0.03);
            g.gain.exponentialRampToValueAtTime(0.001, blazeStart + voice.dur);

            osc.connect(g);
            g.connect(masterGain);

            osc.start(blazeStart);
            osc.stop(blazeStart + voice.dur);
        });

        // 3. Crackling Fire Embers / Sparks (micro-spark cascades)
        const embers = [
            { freq: 1760.00, delay: 0.08, dur: 0.25 }, // A6
            { freq: 2217.46, delay: 0.16, dur: 0.28 }, // C#7
            { freq: 2637.02, delay: 0.24, dur: 0.32 }, // E7
            { freq: 3520.00, delay: 0.32, dur: 0.35 }  // A7
        ];

        embers.forEach(ember => {
            const eOsc = ctx.createOscillator();
            const eGain = ctx.createGain();
            const eStart = blazeStart + ember.delay;

            eOsc.type = 'sine';
            eOsc.frequency.setValueAtTime(ember.freq, eStart);

            eGain.gain.setValueAtTime(0.001, eStart);
            eGain.gain.exponentialRampToValueAtTime(0.12, eStart + 0.015);
            eGain.gain.exponentialRampToValueAtTime(0.0001, eStart + ember.dur);

            eOsc.connect(eGain);
            eGain.connect(masterGain);

            eOsc.start(eStart);
            eOsc.stop(eStart + ember.dur);
        });

    } catch (err) {
        console.warn('Streak audio playback error:', err);
    }
}

window.playRankUpSound = playRankUpSound;
window.playStreakSound = playStreakSound;

const rankUpQuotes = {
    'Պղինձ Գ': 'Բարի սկիզբ՝ պղինձէ առաջին աստիճանդ է, ամէն խաղով աւելի վեր պիտի բարձրանաս։',
    'Պղինձ Բ': 'Պղինձ Բ մտար՝ առաջին քայլերդ արդէն տեղը կը դրուին։',
    'Պղինձ Ա': 'Պղինձ Ա հասար՝ արծաթէն միայն մէկ քայլ հեռու ես։',
    'Արծաթ Գ': 'Շնորհաւոր՝ պղինձը ետեւ թողեցիր եւ արծաթի մակարդակ բարձրացար։',
    'Արծաթ Բ': 'Արծաթ Բ՝ քու արագութիւնդ ու բառերուդ գիտութիւնը աւելի կը փայլին։',
    'Արծաթ Ա': 'Արծաթ Ա հասար՝ ոսկիի դուռը արդէն դիմացդ է։',
    'Ոսկի Գ': 'Ոսկի Գ բարձրացար՝ հիմա արդէն իսկական փորձառու խաղացող ես։',
    'Ոսկի Բ': 'Ոսկի Բ՝ քու աշխատանքդ ու ճշգրտութիւնդ ոսկիի պէս կը փայլին։',
    'Ոսկի Ա': 'Ոսկի Ա հասար՝ ամէն բառ աւելի դիւրին եւ արագ կը գտնես։',
    'Ադամանդ Գ': 'Ադամանդ Գ մտար՝ հազուագիւտ ու փայլուն մակարդակի հասար։',
    'Ադամանդ Բ': 'Ադամանդ Բ՝ քու միտքդ ադամանդի պէս սուր է։',
    'Ադամանդ Ա': 'Ադամանդ Ա հասար՝ միայն քիչեր կը հասնին այս բարձրութեան։',
    'Զմրուխտ Գ': 'Զմրուխտ Գ բարձրացար՝ կանաչ գոհարի պէս թարմ ու կենդանի խաղ։',
    'Զմրուխտ Բ': 'Զմրուխտ Բ՝ ամէն նոր բառով քու յաջողութիւնդ աւելի կը խորանայ։',
    'Զմրուխտ Ա': 'Զմրուխտ Ա հասար՝ գրեթէ գագաթին մօտեցար։',
    'Սուտակ Գ': 'Սուտակ Գ մտար՝ թագաւորական քարի պէս հզօր ու հաստատ։',
    'Սուտակ Բ': 'Սուտակ Բ՝ քու խաղդ արդէն վարպետի մակարդակի շատ մօտ է։',
    'Սուտակ Ա': 'Սուտակ Ա հասար՝ ամէնաբարձր մակարդակին միայն մէկ քայլ մնաց։',
    'Վարպետ': 'Հասար ամէնաբարձր գագաթին՝ դուն արդէն Հայկի Վարպետն ես։'
};

window.showRankUpAnimation = function (rankName, badge) {
    // Dismiss keyboard on mobile to show full screen
    const nativeInput = document.getElementById('native-keyboard-input');
    if (nativeInput) nativeInput.blur();
    if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
    }

    let overlay = document.getElementById('rank-up-overlay');

    // Play rank up fanfare sound
    playRankUpSound();

    const dismissOverlay = () => {
        if (overlay) {
            overlay.classList.remove('show');
        }
    };

    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'rank-up-overlay';
        overlay.className = 'rank-up-overlay';
        overlay.innerHTML = `
            <canvas id="confetti-canvas" class="confetti-canvas"></canvas>
            <div class="rank-up-content">
                <div class="rank-up-label">ՆՈՐ ՄԱԿԱՐԴԱԿ</div>
                <div class="rank-up-badge-wrap">
                    <img class="rank-up-badge" alt="" aria-hidden="true">
                    <span class="rank-up-badge-shine" aria-hidden="true"></span>
                </div>
                <div class="rank-up-name"></div>
                <div class="rank-up-msg">Շնորհաւոր։ Դուք բարձրացաք նոր մակարդակ:</div>
                <button type="button" class="rank-up-btn" id="rank-up-continue-btn">Շարունակել</button>
            </div>
        `;
        document.body.appendChild(overlay);

        const continueBtn = overlay.querySelector('#rank-up-continue-btn');
        if (continueBtn) {
            continueBtn.addEventListener('click', dismissOverlay);
        }
    } else {
        overlay.querySelector('.rank-up-name').textContent = rankName;
    }

    // Trigger reflow to ensure CSS transitions happen properly
    void overlay.offsetWidth;

    overlay.querySelector('.rank-up-badge').src = badge;
    overlay.querySelector('.rank-up-name').textContent = rankName;
    const msgEl = overlay.querySelector('.rank-up-msg');
    if (msgEl) {
        msgEl.textContent = rankUpQuotes[rankName] || 'Շնորհաւոր։ Դուք բարձրացաք նոր մակարդակ։';
    }
    overlay.classList.add('show');

    // Simple confetti
    if (window.startConfetti) {
        window.startConfetti();
    }
};

window.startConfetti = function () {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    let particles = [];
    const colors = ['#8b5cf6', '#3b82f6', '#f97316', '#10b981', '#ef4444'];

    for (let i = 0; i < 100; i++) {
        particles.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height - canvas.height,
            size: Math.random() * 8 + 4,
            speed: Math.random() * 5 + 2,
            color: colors[Math.floor(Math.random() * colors.length)],
            angle: Math.random() * 6.28,
            spin: Math.random() * 0.2 - 0.1
        });
    }

    function update() {
        const overlayObj = document.getElementById('rank-up-overlay');
        if (!overlayObj || !overlayObj.classList.contains('show')) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        particles.forEach(p => {
            p.y += p.speed;
            p.angle += p.spin;
            ctx.fillStyle = p.color;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle);
            ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
            ctx.restore();
            if (p.y > canvas.height) p.y = -20;
        });
        requestAnimationFrame(update);
    }
    update();
};

const streakMotivationalQuotes = [
    'Ամէն օր խաղալով՝ կրակդ վառ կը պահես ու աւելի կը զօրանաս։',
    'Մի՛ ձգեր որ կրակը մարի՝ ամէն օր փոքր խաղ մըն ալ հերիք է։',
    'Այսօր ալ վառ պահեցիր կրակդ՝ վաղն ալ նոյն ձեւով շարունակէ։',
    'Փոքր կայծէն մեծ կրակ կը վառի՝ քու ամէնօրեայ քայլերդ ալ այդպէս են։',
    'Ամէն նոր օր կրակդ աւելի տաք եւ աւելի ուժեղ կը դառնայ։',
    'Քու կրակդ չի մարիր, որովհետեւ ամէն օր կը վերադառնաս։',
    'Ամէն օր քիչ մը խաղալը կրակը կենդանի կը պահէ։',
    'Կրակդ միշտ վառ է՝ հայերէնդ ալ օրէ օր աւելի կը բացուի։',
    'Այսօրուան կրակը վաղուան աւելի մեծ լոյսն է։',
    'Երբ ամէն օր կը խաղաս, փոքր բոցը մեծ ուժ կը դառնայ։',
    'Չկանգնիս՝ կրակդ տաք պահէ եւ նոր բառեր սորվէ։',
    'Ամէն օր գոնէ մէկ խաղ՝ եւ շարքդ երբեք չի կտրուիր։',
    'Կրակդ վառ մնաց, որովհետեւ այսօր ալ ժամանակ տրամադրեցիր։',
    'Օրէ օր կը մեծնայ թէ՛ կրակդ, թէ՛ հայերէնով խաղալու արագութիւնդ։',
    '{count} օր է որ կրակդ վառ է՝ մի՛ ձգեր որ հանգչի։',
    'Արդէն {count} օր իրարու ետեւէ՝ կրակդ ամէն օր աւելի ուժեղ կը վառի։',
    '{count} օրուայ կրակը ցոյց կու տայ, որ ամէն օր կը յիշես հայերէն խաղալ։',
    'Քու {count} օրուայ շարքը տաք կրակի պէս է՝ ամէն օր աւելի կը բարձրանայ։',
    '{count} օր առանց դադրելու՝ այս կրակը քու ամէնօրեայ ուժդ է։',
    'Շնորհաւոր {count} օրուայ շարքդ՝ վաղն ալ արի եւ կրակը վառ պահէ։',
    'Այս {count} օրերու կրակով շատ լաւ սովորութիւն մը շինեցիր։',
    '{count} օր շարունակ վառ մնացիր՝ հիմա ալ յաջորդ օրուան կրակը պատրաստ է։',
    '{count} օր է կը խաղաս՝ ամէն նոր օր կրակիդ նոր ուժ կու տաս։',
    'Ահա {count} օրուայ բոցը՝ փոքր քայլերով մեծ շարք կը կազմես։'
];
const streakMilestoneQuotes = {
    1: [
        'Այսօր վառեցիր առաջին կրակդ։ Ամէն օր գոնէ մէկ խաղ խաղալով՝ կրակը չի մարիր ու օրէ օր կը մեծնայ։',
        'Առաջին օրուան կրակը վառեցաւ։ Վաղը դարձեալ խաղալով թիւդ կը դառնայ 2 օր ու շարքդ կը շարունակուի։',
        'Բարի սկիզբ՝ այսօրուան խաղով սկսաւ քու օրական կրակը։ Ամէն օր վերադարձիր, որ կրակդ վառ մնայ։',
        'Ասիկա քու շարքիդ առաջին օրն է։ Երբ ամէն օր խաղաս, այս փոքր կրակը օրէ օր կը մեծնայ։'
    ],
    2: [
        'Երկրորդ օրն ալ վերադարձար՝ կրակդ արդէն տեղը կը դրուի։',
        'Երկու օր իրարու ետեւէ՝ երէկուան կրակը այսօր ալ վառ պահեցիր։'
    ],
    3: [
        'Երեք օր շարունակ՝ կրակդ արդէն լաւ բռնած է։',
        'Երեք օր է կրակը չի մարիր՝ այսպէս կը սկսի լաւ սովորութիւնը։'
    ],
    5: [
        'Հինգ օր իրարու ետեւէ՝ կրակդ արդէն տաք ու զօրաւոր է։',
        'Հինգ օր վառ մնացիր՝ ամէն օր խաղալը արդէն դիւրին կը դառնայ։'
    ],
    7: [
        'Ամբողջ շաբաթ մը կրակդ վառ պահեցիր՝ 7 օր անընդհատ։',
        'Եօթը օր շարունակ՝ փոքր կայծը արդէն մեծ կրակ դարձած է։'
    ],
    10: [
        'Տասը օր շարունակ՝ կրակդ երկու թիւի հասաւ, մի՛ կանգնիր։',
        'Արդէն 10 օր է կրակդ կը վառի՝ հիանալի սովորութիւն է։'
    ],
    14: [
        'Երկու շաբաթ կրակդ չմարեցաւ՝ ապացուցեցիր որ կրնաս շարունակել։',
        'Տասնչորս օր իրարու ետեւէ՝ կրակդ հաստատ ու կենդանի է։'
    ],
    21: [
        'Քսանմէկ օր է կրակը վառ է՝ ամէն օր խաղալը արդէն բնական դարձած է։',
        'Երեք շաբաթ անընդհատ՝ կրակդ ամէն օր քեզ կը սպասէ։'
    ],
    30: [
        'Ամբողջ ամիս մը՝ 30 օր շարունակ կրակդ վառ պահեցիր։',
        'Երեսուն օր իրարու ետեւէ՝ այս կրակը մեծ աշխատանքի արդիւնք է։'
    ],
    50: [
        'Յիսուն օր շարունակ՝ կրակդ կէս հարիւրի հասաւ։',
        'Արդէն 50 օր է կրակդ կը վառի՝ շարունակէ նոյն թափով։'
    ],
    60: [
        'Երկու ամիս՝ 60 օր շարունակ կրակդ չէ մարած։',
        'Վաթսուն օր իրարու ետեւէ՝ քու կրակդ միշտ բարձր է։'
    ],
    75: [
        'Եօթանասունհինգ օր է կրակդ վառ կը մնայ՝ շատ ուժեղ արդիւնք է։',
        '75 օր իրարու ետեւէ՝ կրակդ հարիւրի ճամբուն վրայ է։'
    ],
    100: [
        'Հարիւր օր շարունակ՝ կրակդ 100 օր վառ պահեցիր, հպարտ եղիր։',
        '100 օրուայ կրակ՝ ամէն օր վերադարձար ու երբեք չմոռցար։'
    ],
    150: [
        'Հարիւր յիսուն օր իրարու ետեւէ՝ կրակդ անհանգիստ կը վառի։',
        '150 օր շարունակ՝ այսքան երկար ժամանակ կրակդ վառ պահելը մեծ բան է։'
    ],
    200: [
        'Երկու հարիւր օր շարունակ՝ կրակդ 200 օրուայ մեծ բոց դարձած է։',
        '200 օր իրարու ետեւէ՝ ամէն օր խաղալը քեզ շատ առաջ տարած է։'
    ],
    365: [
        'Ամբողջ տարի մը՝ 365 օր կրակդ չմարեցաւ։',
        'Մէկ ամբողջ տարի ամէն օր խաղացիր՝ 365 օրուայ անմար կրակ։'
    ]
};
let unusedStreakQuotes = [...streakMotivationalQuotes];

function getMilestoneQuote(streakCount) {
    const entry = streakMilestoneQuotes[streakCount];
    if (!entry) return null;
    if (Array.isArray(entry)) {
        return entry[Math.floor(Math.random() * entry.length)];
    }
    return entry;
}

function getNextStreakQuote(streakCount = 1) {
    if (unusedStreakQuotes.length === 0) {
        unusedStreakQuotes = [...streakMotivationalQuotes];
    }

    const quoteIndex = Math.floor(Math.random() * unusedStreakQuotes.length);
    const quoteTemplate = unusedStreakQuotes.splice(quoteIndex, 1)[0];
    return quoteTemplate.replace(/\{count\}/g, String(streakCount));
}

function typeStreakQuote(message, status, quote) {
    if (!message || !status) return;

    const previousTimer = Number(message.dataset.typingTimer);
    if (previousTimer) window.clearInterval(previousTimer);

    status.textContent = quote;
    message.textContent = '';
    message.classList.add('is-typing');

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        message.textContent = quote;
        message.classList.remove('is-typing');
        delete message.dataset.typingTimer;
        return;
    }

    const characters = Array.from(quote);
    let index = 0;
    const timer = window.setInterval(() => {
        message.textContent += characters[index];
        index++;

        if (index >= characters.length) {
            window.clearInterval(timer);
            delete message.dataset.typingTimer;
            message.classList.remove('is-typing');
        }
    }, 32);
    message.dataset.typingTimer = String(timer);
}

function animateNumberCountUp(el, targetValue, duration = 700, onComplete = null) {
    if (!el) return;
    const target = Math.max(0, Math.round(Number(targetValue) || 0));
    const prevRaf = Number(el.dataset.countRaf);
    if (prevRaf) window.cancelAnimationFrame(prevRaf);

    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion || target === 0) {
        el.textContent = String(target);
        delete el.dataset.countRaf;
        if (onComplete) onComplete();
        return;
    }

    el.textContent = '0';
    const startTime = performance.now();
    const step = (now) => {
        if (!document.body.contains(el)) return;
        const progress = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = String(Math.round(target * eased));
        if (progress < 1) {
            el.dataset.countRaf = String(requestAnimationFrame(step));
        } else {
            el.textContent = String(target);
            delete el.dataset.countRaf;
            if (onComplete) onComplete();
        }
    };
    el.dataset.countRaf = String(requestAnimationFrame(step));
}

// --- STREAK OVERLAY & FIRE ANIMATION ---
window.showStreakAnimation = function (streakCount = 1) {
    // Dismiss keyboard on mobile
    const nativeInput = document.getElementById('native-keyboard-input');
    if (nativeInput) nativeInput.blur();
    if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
    }

    let overlay = document.getElementById('streak-overlay');

    // Play streak celebration sound effect
    playStreakSound();

    const dismissOverlay = () => {
        if (overlay) {
            overlay.classList.remove('show');
            const message = overlay.querySelector('.streak-msg');
            const typingTimer = Number(message?.dataset.typingTimer);
            if (typingTimer) {
                window.clearInterval(typingTimer);
                delete message.dataset.typingTimer;
                message.classList.remove('is-typing');
            }
        }
    };

    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'streak-overlay';
        overlay.className = 'streak-overlay';
        overlay.innerHTML = `
            <canvas id="streak-sparks-canvas" class="streak-sparks-canvas"></canvas>
            <div class="streak-content">
                <div class="streak-label">ՕՐԱԿԱՆ ՇԱՐՔ</div>
                <div class="streak-fire-container">
                    <img class="streak-flame-icon" src="pics/streaks/fire.svg" alt="" aria-hidden="true">
                </div>
                <div class="streak-count-display">
                    <span class="streak-count-number">0</span>
                    <span class="streak-count-text">Օրուայ Շարք</span>
                </div>
                <div class="streak-msg" aria-hidden="true"></div>
                <div class="streak-msg-status" role="status" aria-live="polite"></div>
                <button type="button" class="streak-btn" id="streak-continue-btn">Շարունակել</button>
            </div>
        `;
        document.body.appendChild(overlay);

        const continueBtn = overlay.querySelector('#streak-continue-btn');
        if (continueBtn) {
            continueBtn.addEventListener('click', dismissOverlay);
        }
    }

    const streakNumberEl = overlay.querySelector('.streak-count-number');
    if (streakNumberEl) {
        streakNumberEl.classList.remove('is-popped');
        animateNumberCountUp(streakNumberEl, streakCount, 750, () => {
            streakNumberEl.classList.add('is-popped');
        });
    }

    const quote = getMilestoneQuote(streakCount) || getNextStreakQuote(streakCount);
    typeStreakQuote(
        overlay.querySelector('.streak-msg'),
        overlay.querySelector('.streak-msg-status'),
        quote
    );

    // Trigger reflow to ensure CSS transitions happen properly
    void overlay.offsetWidth;
    overlay.classList.add('show');

    // Start energetic fire sparks/embers effect
    if (window.startStreakSparks) {
        window.startStreakSparks();
    }
};

window.startStreakSparks = function () {
    const canvas = document.getElementById('streak-sparks-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    let sparks = [];
    const sparkColors = ['#ff4500', '#ff7700', '#ffaa00', '#fbbf24', '#ef4444', '#f97316'];

    for (let i = 0; i < 48; i++) {
        sparks.push({
            x: Math.random() * canvas.width,
            y: canvas.height + Math.random() * 200,
            size: Math.random() * 5 + 2,
            speedY: Math.random() * 3 + 2,
            speedX: Math.random() * 2 - 1,
            color: sparkColors[Math.floor(Math.random() * sparkColors.length)],
            alpha: Math.random() * 0.7 + 0.3,
            flicker: Math.random() * 0.05 + 0.02
        });
    }

    function update() {
        const overlayObj = document.getElementById('streak-overlay');
        if (!overlayObj || !overlayObj.classList.contains('show')) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        sparks.forEach(s => {
            s.y -= s.speedY;
            s.x += s.speedX + Math.sin(s.y * 0.02) * 0.5;
            s.alpha += Math.sin(s.y * 0.1) * s.flicker;
            const clampedAlpha = Math.max(0.1, Math.min(1, s.alpha));

            ctx.globalAlpha = clampedAlpha;
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
            ctx.fill();

            // Reset when spark reaches top
            if (s.y < -20) {
                s.y = canvas.height + Math.random() * 50;
                s.x = Math.random() * canvas.width;
            }
        });
        ctx.globalAlpha = 1.0;
        requestAnimationFrame(update);
    }
    update();
};

// --- XP EARNED BURST ANIMATION ---
function playXpSound() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }

        const now = ctx.currentTime;
        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(0.24, now);
        masterGain.connect(ctx.destination);

        const notes = [
            { freq: 587.33, time: 0.00, dur: 0.14 },
            { freq: 880.00, time: 0.07, dur: 0.22 },
            { freq: 1174.66, time: 0.14, dur: 0.30 }
        ];

        notes.forEach(note => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            const start = now + note.time;

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(note.freq, start);
            g.gain.setValueAtTime(0.001, start);
            g.gain.exponentialRampToValueAtTime(0.3, start + 0.02);
            g.gain.exponentialRampToValueAtTime(0.001, start + note.dur);

            osc.connect(g);
            g.connect(masterGain);
            osc.start(start);
            osc.stop(start + note.dur);
        });
    } catch (err) {
        console.warn('XP audio playback error:', err);
    }
}

let xpAnimationTimer = null;
let xpAnimationCleanupTimer = null;

window.showXpAnimation = function (xpAmount) {
    const amount = Math.max(0, Math.round(Number(xpAmount) || 0));
    if (amount <= 0) return;

    playXpSound();

    if (xpAnimationTimer) {
        window.clearTimeout(xpAnimationTimer);
        xpAnimationTimer = null;
    }
    if (xpAnimationCleanupTimer) {
        window.clearTimeout(xpAnimationCleanupTimer);
        xpAnimationCleanupTimer = null;
    }

    const existing = document.getElementById('xp-burst-container');
    if (existing) existing.remove();

    const container = document.createElement('div');
    container.id = 'xp-burst-container';
    container.className = 'xp-burst-container';
    container.setAttribute('role', 'status');
    container.setAttribute('aria-live', 'polite');

    const sparklesMarkup = Array.from({ length: 8 }, (_, idx) => {
        const angle = (idx * 45) + (idx % 2 === 0 ? 10 : -10);
        const distance = 64 + (idx % 2) * 18;
        const delay = (idx % 4) * 40;
        return `<span class="xp-sparkle" style="--xp-angle: ${angle}deg; --xp-dist: ${distance}px; --xp-delay: ${delay}ms;" aria-hidden="true"></span>`;
    }).join('');

    container.innerHTML = `
        <div class="xp-burst-ring" aria-hidden="true"></div>
        <div class="xp-sparkles" aria-hidden="true">${sparklesMarkup}</div>
        <div class="xp-burst-card">
            <span class="xp-burst-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 2l2.6 6.2 6.6.6-5 4.4 1.5 6.5L12 16.3l-5.7 3.4 1.5-6.5-5-4.4 6.6-.6L12 2z"/>
                </svg>
            </span>
            <div class="xp-burst-text">
                <div class="xp-burst-amount">+<span class="xp-burst-number">0</span> Նիշ</div>
                <div class="xp-burst-sub">Վաստակած էք</div>
            </div>
        </div>
    `;

    document.body.appendChild(container);
    void container.offsetWidth;
    container.classList.add('show');

    animateNumberCountUp(container.querySelector('.xp-burst-number'), amount, 550);

    xpAnimationTimer = window.setTimeout(() => {
        container.classList.remove('show');
        container.classList.add('hide');
        xpAnimationCleanupTimer = window.setTimeout(() => {
            container.remove();
            xpAnimationCleanupTimer = null;
        }, 420);
        xpAnimationTimer = null;
    }, 2200);
};

// --- GUEST OVERLAY ---
window.showGuestOverlay = function () {
    // Dismiss keyboard on mobile
    const nativeInput = document.getElementById('native-keyboard-input');
    if (nativeInput) nativeInput.blur();
    if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
    }

    let overlay = document.getElementById('guest-overlay');

    const dismissOverlay = () => {
        if (overlay) {
            overlay.classList.remove('show');
        }
    };

    const handleSignup = () => {
        dismissOverlay();
        if (typeof window.openAuthModal === 'function') {
            window.openAuthModal('signup');
        } else {
            window.location.href = 'index.html?auth=signup';
        }
    };

    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'guest-overlay';
        overlay.className = 'guest-overlay';
        overlay.innerHTML = `
            <div class="guest-content">
                <div class="guest-label">ՀԻՒՐԻ ԿԱՐԳԱՎԻՃԱԿ</div>
                <div class="guest-icon-container">
                    <div class="guest-icon-glow"></div>
                    <img class="guest-icon" src="pics/profiles/profile-0-static.svg" alt="" width="132" height="132">
                </div>
                <div class="guest-title">Կը խաղաք որպէս հիւր</div>
                <div class="guest-msg">Ձեր նիշերը պիտի չպահուին: Գրանցուեցէ՛ք ձեր նիշերը պահպանելու համար:</div>
                <div class="guest-actions">
                    <button type="button" class="guest-signup-btn" id="guest-signup-btn">
                        <span>Գրանցուիլ</span>
                    </button>
                    <button type="button" class="guest-continue-btn" id="guest-continue-btn">
                        <span>Շարունակել որպէս Հիւր</span>
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const signupBtn = overlay.querySelector('#guest-signup-btn');
        if (signupBtn) {
            signupBtn.addEventListener('click', handleSignup);
        }

        const continueBtn = overlay.querySelector('#guest-continue-btn');
        if (continueBtn) {
            continueBtn.addEventListener('click', dismissOverlay);
        }
    }

    // Trigger reflow
    void overlay.offsetWidth;
    overlay.classList.add('show');
};

// --- SERVICE WORKER REGISTRATION ---
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
            .then(reg => {
                reg.update().catch(() => {});
            })
            .catch(err => console.error('Service Worker registration failed', err));
    });
}
