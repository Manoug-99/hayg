(() => {
    const client = window.HaygAPI?.getClient();
    if (!client) return;

    const root = document.createElement('div');
    root.id = 'messaging-root';
    root.innerHTML = `
        <div class="message-launcher" id="message-launcher" hidden>
            <button class="message-launch-button" id="message-compose-open" type="button" aria-label="Հաղորդագրութիւններ" title="Հաղորդագրութիւններ">
                <img class="message-inbox-icon" src="pics/profiles/inbox.png" alt="" aria-hidden="true">
                <span class="message-button-label">Հաղորդագրութիւններ</span>
                <span class="message-unread-dot" id="message-unread-dot" aria-hidden="true" hidden></span>
            </button>
        </div>
        <div class="message-backdrop" id="message-inbox" hidden>
            <section class="message-dialog message-inbox-dialog" role="dialog" aria-modal="true" aria-labelledby="message-inbox-title">
                <div class="message-dialog-heading">
                    <div>
                        <h2 id="message-inbox-title">Հաղորդագրութիւններ</h2>
                    </div>
                    <button class="message-close-button" id="message-inbox-close" type="button" aria-label="Փակել">×</button>
                </div>
                <div class="message-admin-inbox" id="message-admin-inbox" hidden>
                    <div class="message-admin-filters" id="message-admin-filters" role="group" aria-label="Հաղորդագրութիւններու զտիչ">
                        <button class="message-filter-button is-active" type="button" data-message-filter="all" aria-pressed="true">Բոլորը</button>
                        <button class="message-filter-button" type="button" data-message-filter="user" aria-pressed="false">Ըստ օգտատիրոջ</button>
                        <button class="message-filter-button" type="button" data-message-filter="broadcast" aria-pressed="false">Միայն բոլորին ղրկուած</button>
                    </div>
                    <div class="message-admin-user-filter" id="message-admin-user-filter" hidden>
                        <label for="message-inbox-search">Ընտրէ՛ օգտատէրը</label>
                        <div class="message-autocomplete">
                            <input class="message-search-input" id="message-inbox-search" type="search" role="combobox" aria-autocomplete="list" aria-controls="message-inbox-user-options" aria-expanded="false" autocomplete="off" placeholder="Փնտռել օգտատէր">
                            <div class="message-autocomplete-options" id="message-inbox-user-options" role="listbox" hidden></div>
                        </div>
                        <p class="message-search-empty" id="message-inbox-search-empty" role="status" hidden>Օգտատէր չգտնուեցաւ։</p>
                    </div>
                    <button class="message-secondary-button" id="message-inbox-compose" type="button">Նոր հաղորդագրութիւն</button>
                </div>
                <p class="message-status" id="message-inbox-status" aria-live="polite"></p>
                <div class="message-list" id="message-inbox-list" aria-live="polite"></div>
            </section>
        </div>
        <div class="message-backdrop" id="message-composer" hidden>
            <section class="message-dialog" role="dialog" aria-modal="true" aria-labelledby="message-composer-title">
                <div class="message-dialog-heading">
                    <div>
                        <p class="message-eyebrow">Կառավարում</p>
                        <h2 id="message-composer-title">Նոր հաղորդագրութիւն</h2>
                    </div>
                    <button class="message-close-button" id="message-compose-close" type="button" aria-label="Փակել">×</button>
                </div>
                <form id="message-compose-form">
                    <label for="message-recipient-search">Ստացող</label>
                    <div class="message-autocomplete">
                        <input class="message-search-input" id="message-recipient-search" type="search" role="combobox" aria-autocomplete="list" aria-controls="message-recipient-options" aria-expanded="false" autocomplete="off" placeholder="Փնտռել ստացողը" value="Բոլոր օգտատէրերը">
                        <div class="message-autocomplete-options" id="message-recipient-options" role="listbox" hidden></div>
                    </div>
                    <p class="message-search-empty" id="message-recipient-search-empty" role="status" hidden>Օգտատէր չգտնուեցաւ։</p>
                    <label for="message-compose-body">Հաղորդագրութիւն</label>
                    <textarea id="message-compose-body" rows="5" maxlength="2000" required></textarea>
                    <p class="message-status" id="message-compose-status" aria-live="polite"></p>
                    <button class="message-primary-button" id="message-send" type="submit">Ուղարկել</button>
                </form>
            </section>
        </div>`;
    document.body.appendChild(root);

    const launcher = root.querySelector('#message-launcher');
    const launcherButton = root.querySelector('#message-compose-open');
    const unreadDot = root.querySelector('#message-unread-dot');
    const isMainMenu = Boolean(document.querySelector('.navbar'));
    if (isMainMenu) {
        const navActions = document.querySelector('.nav-actions');
        const themeToggle = navActions?.querySelector('#dark-mode-toggle');
        if (navActions && themeToggle) {
            launcher.classList.add('message-launcher-nav');
            navActions.insertBefore(launcher, themeToggle.nextSibling);
        }
    }

    const inbox = root.querySelector('#message-inbox');
    const inboxList = root.querySelector('#message-inbox-list');
    const inboxStatus = root.querySelector('#message-inbox-status');
    const adminInbox = root.querySelector('#message-admin-inbox');
    const adminFilterButtons = [...root.querySelectorAll('[data-message-filter]')];
    const adminUserFilter = root.querySelector('#message-admin-user-filter');
    const inboxRecipientSearch = root.querySelector('#message-inbox-search');
    const inboxRecipientOptions = root.querySelector('#message-inbox-user-options');
    const inboxSearchEmpty = root.querySelector('#message-inbox-search-empty');
    const composer = root.querySelector('#message-composer');
    const composeForm = root.querySelector('#message-compose-form');
    const recipientSearch = root.querySelector('#message-recipient-search');
    const recipientOptions = root.querySelector('#message-recipient-options');
    const recipientSearchEmpty = root.querySelector('#message-recipient-search-empty');
    const composeBody = root.querySelector('#message-compose-body');
    const composeStatus = root.querySelector('#message-compose-status');
    const sendButton = root.querySelector('#message-send');

    let activeUserId = null;
    let isMessageAdmin = false;
    let inboxRequestId = 0;
    let messageRecipients = [];
    let adminFilter = 'all';
    let selectedAdminUserId = null;
    let composeRecipientId = 'all';

    function updateUnreadIndicator(hasUnread) {
        unreadDot.hidden = !hasUnread;
        const label = hasUnread
            ? 'Հաղորդագրութիւններ, չկարդացուած հաղորդագրութիւն կայ'
            : 'Հաղորդագրութիւններ';
        launcherButton.setAttribute('aria-label', label);
        launcherButton.title = label;
    }

    function updatePageScrollLock() {
        const isOverlayOpen = !inbox.hidden || !composer.hidden;
        document.documentElement.classList.toggle('message-overlay-open', isOverlayOpen);
        document.body.classList.toggle('message-overlay-open', isOverlayOpen);
    }

    function normalizeSearchText(value) {
        return value.normalize('NFKC').toLocaleLowerCase();
    }

    function recipientName(user) {
        return user.full_name?.trim() || user.user_id;
    }

    function closeAutocomplete(input, options) {
        options.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    }

    function renderAutocompleteOptions(input, options, emptyMessage, query, entries) {
        const normalizedQuery = normalizeSearchText(query.trim());
        const matchingUsers = entries.filter(entry => (
            !entry.alwaysVisible
            && (!normalizedQuery || entry.searchText.includes(normalizedQuery))
        ));
        const visibleEntries = entries.filter(entry => (
            entry.alwaysVisible
            || !normalizedQuery
            || entry.searchText.includes(normalizedQuery)
        ));

        options.replaceChildren();
        visibleEntries.forEach((entry, index) => {
            const option = document.createElement('div');
            option.className = 'message-autocomplete-option';
            option.id = `${options.id}-option-${index}`;
            option.setAttribute('role', 'option');
            option.setAttribute('aria-selected', 'false');
            option.tabIndex = -1;
            option.textContent = entry.label;
            option.addEventListener('pointerdown', event => event.preventDefault());
            option.addEventListener('click', entry.onSelect);
            options.appendChild(option);
        });

        options.hidden = visibleEntries.length === 0;
        input.setAttribute('aria-expanded', String(!options.hidden));
        input.removeAttribute('aria-activedescendant');
        emptyMessage.hidden = !normalizedQuery || matchingUsers.length > 0;
    }

    function moveAutocompleteSelection(input, options, direction) {
        const items = [...options.querySelectorAll('[role="option"]')];
        if (!items.length) return;

        const currentIndex = items.findIndex(item => item.id === input.getAttribute('aria-activedescendant'));
        const nextIndex = currentIndex < 0
            ? (direction > 0 ? 0 : items.length - 1)
            : (currentIndex + direction + items.length) % items.length;
        input.setAttribute('aria-activedescendant', items[nextIndex].id);
        items.forEach((item, index) => {
            const isActive = index === nextIndex;
            item.classList.toggle('is-active', isActive);
            item.setAttribute('aria-selected', String(isActive));
        });
        items[nextIndex].scrollIntoView({ block: 'nearest' });
    }

    function handleAutocompleteKeydown(event, input, options) {
        if (options.hidden) return;

        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            moveAutocompleteSelection(input, options, event.key === 'ArrowDown' ? 1 : -1);
        } else if (event.key === 'Enter') {
            const activeId = input.getAttribute('aria-activedescendant');
            const activeOption = activeId
                ? options.querySelector(`#${CSS.escape(activeId)}`)
                : null;
            const firstOption = options.querySelector('[role="option"]');
            const option = activeOption || firstOption;
            if (option) {
                event.preventDefault();
                option.click();
            }
        } else if (event.key === 'Escape') {
            closeAutocomplete(input, options);
        }
    }

    function renderAdminRecipientOptions() {
        const selectedUser = messageRecipients.find(user => user.user_id === selectedAdminUserId);
        const selectedLabel = selectedUser ? recipientName(selectedUser) : '';
        const query = inboxRecipientSearch.value === selectedLabel ? '' : inboxRecipientSearch.value;
        const entries = messageRecipients.map(user => ({
            label: recipientName(user),
            searchText: normalizeSearchText(`${recipientName(user)} ${user.user_id}`),
            onSelect: () => {
                selectedAdminUserId = user.user_id;
                inboxRecipientSearch.value = recipientName(user);
                closeAutocomplete(inboxRecipientSearch, inboxRecipientOptions);
                loadSelectedInbox();
            }
        }));
        renderAutocompleteOptions(
            inboxRecipientSearch,
            inboxRecipientOptions,
            inboxSearchEmpty,
            query,
            entries
        );
    }

    function renderComposeRecipientOptions() {
        const selectedUser = messageRecipients.find(user => user.user_id === composeRecipientId);
        const selectedLabel = composeRecipientId === 'all'
            ? 'Բոլոր օգտատէրերը'
            : selectedUser ? recipientName(selectedUser) : '';
        const query = recipientSearch.value === selectedLabel ? '' : recipientSearch.value;
        const entries = [{
            label: 'Բոլոր օգտատէրերը',
            searchText: normalizeSearchText('Բոլոր օգտատէրերը'),
            alwaysVisible: true,
            onSelect: () => {
                composeRecipientId = 'all';
                recipientSearch.value = 'Բոլոր օգտատէրերը';
                closeAutocomplete(recipientSearch, recipientOptions);
            }
        }, ...messageRecipients.map(user => ({
            label: recipientName(user),
            searchText: normalizeSearchText(`${recipientName(user)} ${user.user_id}`),
            onSelect: () => {
                composeRecipientId = user.user_id;
                recipientSearch.value = recipientName(user);
                closeAutocomplete(recipientSearch, recipientOptions);
            }
        }))];
        renderAutocompleteOptions(
            recipientSearch,
            recipientOptions,
            recipientSearchEmpty,
            query,
            entries
        );
    }

    function formatMessageDate(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '';

        const parts = new Intl.DateTimeFormat('hy-AM', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        }).formatToParts(date);
        const day = parts.find(part => part.type === 'day').value;
        const month = parts.find(part => part.type === 'month').value.replace(/[.,]/g, '');
        const year = parts.find(part => part.type === 'year').value;
        return `${day} ${month} ${year}`;
    }

    function renderInbox(messages, {
        canAcknowledge,
        canDelete,
        showReadStatus = true,
        showRecipient = false
    }) {
        inboxList.replaceChildren();
        if (messages.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'message-empty';
            empty.textContent = 'Հաղորդագրութիւններ չկան։';
            inboxList.appendChild(empty);
            return;
        }

        for (const message of messages) {
            const card = document.createElement('article');
            card.className = 'message-card';

            const header = document.createElement('div');
            header.className = 'message-card-header';

            const date = document.createElement('time');
            date.className = 'message-card-date';
            date.dateTime = message.created_at;
            date.textContent = formatMessageDate(message.created_at);
            header.appendChild(date);

            const badges = document.createElement('div');
            badges.className = 'message-card-badges';
            if (showReadStatus) {
                const readBadge = document.createElement('span');
                readBadge.className = `message-read-badge${message.acknowledged_at ? ' is-read' : ''}`;
                readBadge.textContent = message.acknowledged_at ? 'Կարդացուած' : 'Նոր';
                badges.appendChild(readBadge);
            }
            if (message.is_broadcast) {
                const broadcastBadge = document.createElement('span');
                broadcastBadge.className = 'message-broadcast-badge';
                broadcastBadge.textContent = 'Բոլոր օգտատէրերուն';
                badges.appendChild(broadcastBadge);
            } else if (showRecipient) {
                const recipientBadge = document.createElement('span');
                recipientBadge.className = 'message-recipient-badge';
                recipientBadge.textContent = message.recipient_name || message.recipient_id;
                badges.appendChild(recipientBadge);
            }
            if (badges.childElementCount) {
                header.appendChild(badges);
            }

            const body = document.createElement('p');
            body.className = 'message-card-body';
            body.textContent = message.body;
            card.append(header, body);

            const actions = document.createElement('div');
            actions.className = 'message-card-actions';
            if (canAcknowledge && !message.acknowledged_at) {
                const acknowledgeButton = document.createElement('button');
                acknowledgeButton.className = 'message-secondary-button';
                acknowledgeButton.type = 'button';
                acknowledgeButton.textContent = 'Կարդացուած նշել';
                acknowledgeButton.addEventListener('click', async () => {
                    acknowledgeButton.disabled = true;
                    inboxStatus.textContent = '';
                    try {
                        const { error } = await client.rpc('acknowledge_site_message', {
                            p_message_id: message.id
                        });
                        if (error) throw error;
                        await loadSelectedInbox();
                    } catch (error) {
                        console.error('Could not acknowledge message:', error);
                        inboxStatus.textContent = 'Չյաջողեցաւ պահել։ Խնդրեմ փորձեցէ՛ք կրկին։';
                        acknowledgeButton.disabled = false;
                    }
                });
                actions.appendChild(acknowledgeButton);
            }
            if (canDelete) {
                const deleteButton = document.createElement('button');
                deleteButton.className = 'message-delete-button';
                deleteButton.type = 'button';
                deleteButton.textContent = 'Ջնջել';
                deleteButton.addEventListener('click', async () => {
                    if (!window.confirm('Ջնջե՞լ այս հաղորդագրութիւնը։ Այս գործողութիւնը կարելի չէ ետ բերել։')) return;
                    deleteButton.disabled = true;
                    inboxStatus.textContent = '';
                    try {
                        const { error } = await client.rpc('delete_site_message', {
                            p_message_id: message.id
                        });
                        if (error) throw error;
                        await loadSelectedInbox();
                    } catch (error) {
                        console.error('Could not delete message:', error);
                        inboxStatus.textContent = 'Չյաջողեցաւ ջնջել հաղորդագրութիւնը։';
                        deleteButton.disabled = false;
                    }
                });
                actions.appendChild(deleteButton);
            }
            if (actions.childElementCount) card.appendChild(actions);
            inboxList.appendChild(card);
        }
    }

    async function loadPersonalInbox(userId) {
        const requestId = ++inboxRequestId;
        inboxStatus.textContent = '';
        inboxList.replaceChildren();

        try {
            const { data, error } = await client.rpc('get_site_message_inbox');
            if (activeUserId !== userId || requestId !== inboxRequestId) return;
            if (error) throw error;

            const messages = Array.isArray(data) ? data.slice(0, 5) : [];
            updateUnreadIndicator(messages.some(message => !message.acknowledged_at));
            renderInbox(messages, {
                canAcknowledge: true,
                canDelete: isMessageAdmin
            });
        } catch (error) {
            if (activeUserId !== userId || requestId !== inboxRequestId) return;
            console.error('Could not load messages:', error);
            inboxStatus.textContent = 'Չյաջողեցաւ բեռնել հաղորդագրութիւնները։';
        }
    }

    async function loadAdminInbox(userId, filter, recipientId = null) {
        const requestId = ++inboxRequestId;
        inboxStatus.textContent = '';
        inboxList.replaceChildren();

        try {
            const { data, error } = await client.rpc('get_site_messages_for_admin', {
                p_filter: filter,
                p_user_id: recipientId
            });
            if (activeUserId !== userId || requestId !== inboxRequestId) return;
            if (error) throw error;

            renderInbox(Array.isArray(data) ? data : [], {
                canAcknowledge: false,
                canDelete: true,
                showReadStatus: filter === 'user',
                showRecipient: filter === 'all'
            });
        } catch (error) {
            if (activeUserId !== userId || requestId !== inboxRequestId) return;
            console.error('Could not load admin messages:', error);
            inboxStatus.textContent = 'Չյաջողեցաւ բեռնել հաղորդագրութիւնները։';
        }
    }

    async function loadSelectedInbox() {
        if (!activeUserId) return;
        if (!isMessageAdmin) {
            await loadPersonalInbox(activeUserId);
            return;
        }

        if (adminFilter === 'user') {
            if (!selectedAdminUserId) {
                inboxRequestId++;
                inboxStatus.textContent = 'Ընտրէ՛ օգտատէրը՝ անոր հաղորդագրութիւնները տեսնելու համար։';
                inboxList.replaceChildren();
                return;
            }
            await loadAdminInbox(activeUserId, 'user', selectedAdminUserId);
            return;
        }

        await loadAdminInbox(activeUserId, adminFilter);
    }

    async function loadRecipients(userId) {
        const { data, error } = await client.rpc('get_site_message_recipients');
        if (activeUserId !== userId) return;
        if (error) {
            console.error('Could not load message recipients:', error);
            inboxStatus.textContent = 'Չյաջողեցաւ բեռնել օգտատէրերու ցանկը։';
            return;
        }

        messageRecipients = Array.isArray(data) ? data : [];
        if (adminFilter === 'user' && document.activeElement === inboxRecipientSearch) {
            renderAdminRecipientOptions();
        }
        if (document.activeElement === recipientSearch) {
            renderComposeRecipientOptions();
        }
    }

    async function loadAdminTools(userId) {
        const { data, error } = await client.rpc('is_site_message_admin');
        if (activeUserId !== userId) return;
        if (error) {
            console.error('Could not verify message admin:', error);
            return;
        }

        isMessageAdmin = Boolean(data);
        adminInbox.hidden = !isMessageAdmin;
        if (!isMessageAdmin) return;

        await loadRecipients(userId);
        if (activeUserId === userId && !inbox.hidden) {
            await loadSelectedInbox();
        }
    }

    async function handleSession(session) {
        const userId = session?.user?.id || null;
        if (userId === activeUserId) return;

        activeUserId = userId;
        isMessageAdmin = false;
        adminFilter = 'all';
        selectedAdminUserId = null;
        composeRecipientId = 'all';
        messageRecipients = [];
        inboxRecipientSearch.value = '';
        recipientSearch.value = 'Բոլոր օգտատէրերը';
        adminUserFilter.hidden = true;
        adminFilterButtons.forEach(button => {
            const isActive = button.dataset.messageFilter === 'all';
            button.classList.toggle('is-active', isActive);
            button.setAttribute('aria-pressed', String(isActive));
        });
        closeAutocomplete(inboxRecipientSearch, inboxRecipientOptions);
        closeAutocomplete(recipientSearch, recipientOptions);
        inboxRequestId++;
        updateUnreadIndicator(false);
        inbox.hidden = true;
        composer.hidden = true;
        adminInbox.hidden = true;
        updatePageScrollLock();
        launcher.hidden = !userId || !isMainMenu;

        if (!userId) return;
        await Promise.all([
            loadPersonalInbox(userId),
            loadAdminTools(userId)
        ]);
    }

    launcherButton.addEventListener('click', async () => {
        inbox.hidden = false;
        updatePageScrollLock();
        await loadSelectedInbox();
    });

    root.querySelector('#message-inbox-close').addEventListener('click', () => {
        inbox.hidden = true;
        closeAutocomplete(inboxRecipientSearch, inboxRecipientOptions);
        updatePageScrollLock();
    });
    inbox.addEventListener('click', event => {
        if (event.target === inbox) {
            inbox.hidden = true;
            closeAutocomplete(inboxRecipientSearch, inboxRecipientOptions);
            updatePageScrollLock();
        }
    });

    adminFilterButtons.forEach(button => {
        button.addEventListener('click', () => {
            adminFilter = button.dataset.messageFilter;
            adminFilterButtons.forEach(filterButton => {
                const isActive = filterButton === button;
                filterButton.classList.toggle('is-active', isActive);
                filterButton.setAttribute('aria-pressed', String(isActive));
            });
            adminUserFilter.hidden = adminFilter !== 'user';
            inboxStatus.textContent = '';
            if (adminFilter === 'user') {
                renderAdminRecipientOptions();
            } else {
                closeAutocomplete(inboxRecipientSearch, inboxRecipientOptions);
            }
            loadSelectedInbox();
        });
    });

    inboxRecipientSearch.addEventListener('input', () => {
        selectedAdminUserId = null;
        inboxRequestId++;
        inboxStatus.textContent = '';
        inboxList.replaceChildren();
        renderAdminRecipientOptions();
    });

    inboxRecipientSearch.addEventListener('focus', renderAdminRecipientOptions);
    inboxRecipientSearch.addEventListener('keydown', event => {
        handleAutocompleteKeydown(event, inboxRecipientSearch, inboxRecipientOptions);
    });

    recipientSearch.addEventListener('input', () => {
        composeRecipientId = null;
        renderComposeRecipientOptions();
    });

    recipientSearch.addEventListener('focus', renderComposeRecipientOptions);
    recipientSearch.addEventListener('keydown', event => {
        handleAutocompleteKeydown(event, recipientSearch, recipientOptions);
    });

    document.addEventListener('pointerdown', event => {
        if (!adminUserFilter.contains(event.target)) {
            closeAutocomplete(inboxRecipientSearch, inboxRecipientOptions);
        }
        if (!recipientSearch.parentElement.contains(event.target)) {
            closeAutocomplete(recipientSearch, recipientOptions);
        }
    });

    root.querySelector('#message-inbox-compose').addEventListener('click', () => {
        inbox.hidden = true;
        closeAutocomplete(inboxRecipientSearch, inboxRecipientOptions);
        composer.hidden = false;
        updatePageScrollLock();
        recipientSearch.focus();
        renderComposeRecipientOptions();
    });

    root.querySelector('#message-compose-close').addEventListener('click', () => {
        composer.hidden = true;
        closeAutocomplete(recipientSearch, recipientOptions);
        updatePageScrollLock();
    });

    composer.addEventListener('click', event => {
        if (event.target === composer) {
            composer.hidden = true;
            closeAutocomplete(recipientSearch, recipientOptions);
            updatePageScrollLock();
        }
    });

    composeForm.addEventListener('submit', async event => {
        event.preventDefault();
        if (!composeRecipientId) {
            composeStatus.textContent = 'Խնդրեմ ընտրեցէ՛ք ստացողը։';
            recipientSearch.focus();
            return;
        }

        sendButton.disabled = true;
        composeStatus.textContent = '';

        try {
            const { error } = await client.rpc('send_site_message', {
                p_recipient_id: composeRecipientId === 'all' ? null : composeRecipientId,
                p_body: composeBody.value.trim()
            });
            if (error) throw error;

            composeForm.reset();
            composeRecipientId = 'all';
            closeAutocomplete(recipientSearch, recipientOptions);
            composeStatus.textContent = 'Հաղորդագրութիւնը ղրկուեցաւ։';
            if (window.showToast) window.showToast('Հաղորդագրութիւնը ղրկուեցաւ։', 'success');
        } catch (error) {
            console.error('Could not send message:', error);
            composeStatus.textContent = 'Չյաջողեցաւ ուղարկել հաղորդագրութիւնը։';
        } finally {
            sendButton.disabled = false;
        }
    });

    client.auth.onAuthStateChange((_event, session) => {
        window.setTimeout(() => handleSession(session), 0);
    });
})();
