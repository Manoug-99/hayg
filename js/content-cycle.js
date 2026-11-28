(() => {
    const memory = new Map();
    const memoryOnly = new Set();
    const storagePrefix = "hayg_content_cycle_";

    function next(key, items, getId = item => String(item)) {
        if (!Array.isArray(items) || items.length === 0) {
            throw new Error(`Cannot select from an empty content pool: ${key}`);
        }

        const entries = new Map();
        items.forEach(item => {
            const id = String(getId(item));
            if (!entries.has(id)) entries.set(id, item);
        });

        const ids = [...entries.keys()];
        const signature = JSON.stringify(ids);
        let state;
        if (memoryOnly.has(key)) {
            state = memory.get(key);
        } else {
            try {
                const saved = localStorage.getItem(storagePrefix + key);
                state = saved ? JSON.parse(saved) : memory.get(key);
            } catch (error) {
                console.error(`Could not read the ${key} content cycle from local storage:`, error);
                state = memory.get(key);
            }
        }

        if (!state || state.signature !== signature || !Array.isArray(state.used)) {
            state = { signature, used: [] };
        }

        const used = new Set(state.used.filter(id => ids.includes(id)));
        let remaining = ids.filter(id => !used.has(id));
        if (remaining.length === 0) {
            used.clear();
            remaining = ids;
        }

        const selectedId = remaining[Math.floor(Math.random() * remaining.length)];
        used.add(selectedId);
        state = { signature, used: [...used] };
        memory.set(key, state);

        try {
            localStorage.setItem(storagePrefix + key, JSON.stringify(state));
            memoryOnly.delete(key);
        } catch (error) {
            console.error(`Could not save the ${key} content cycle to local storage:`, error);
            memoryOnly.add(key);
        }

        return entries.get(selectedId);
    }

    window.HaygContentCycle = { next };
})();
