// NeuroLens Content Script

let adhdContainer = null;
let lastMouseX = 0;
let lastMouseY = 0;
let ttsButton = null;
let currentUtterance = null;
let readingRuler = null;
let chatWidget = null;
let chatMessagesContainer = null;

// Track mouse for context menu tooltips and reading ruler
document.addEventListener('mousemove', (e) => {
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;

  if (readingRuler) {
    readingRuler.style.top = `${e.clientY}px`;
  }
});

// Update pageX/Y for context menus on right click
document.addEventListener('contextmenu', (e) => {
  lastMouseX = e.pageX;
  lastMouseY = e.pageY;
});

document.addEventListener('mouseup', handleTextSelection);
document.addEventListener('mousedown', (e) => {
  if (ttsButton && e.target !== ttsButton) {
    ttsButton.remove();
    ttsButton = null;
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'PING') {
    sendResponse({ action: 'PONG' });
    return true;
  }

  if (request.action === 'EXTRACT_CONTENT') {
    const content = extractMainContent();
    sendResponse({ content });
    return true;
  }

  if (request.action === 'TOGGLE_MODE') {
    handleModeToggle(request.mode, request.value);
    sendResponse({ success: true });
  }

  if (request.action === 'ADHD_SUMMARY_READY') {
    renderAdhdSummary(request.data);
    sendResponse({ success: true });
  }

  if (request.action === 'SHOW_TOOLTIP') {
    showTooltip(request.data);
    sendResponse({ success: true });
  }

  if (request.action === 'CHAT_RESPONSE') {
    addChatMessage(request.data.text, 'ai');
    sendResponse({ success: true });
  }
});

let adhdData = null;
let isAdhdCollapsed = false;

function handleModeToggle(mode, isActive) {
  if (mode === 'dyslexia') document.body.classList.toggle('neurolens-dyslexia-mode', isActive);
  if (mode === 'focus') document.body.classList.toggle('neurolens-focus-mode', isActive);
  if (mode === 'highContrast') document.body.classList.toggle('neurolens-high-contrast', isActive);
  
  if (mode === 'sensory') {
    document.body.classList.toggle('neurolens-sensory-mode', isActive);
    if (isActive) document.querySelectorAll('video, audio').forEach(media => media.pause());
  }

  if (mode === 'bionic') {
    if (isActive && !document.body.dataset.bionicApplied) {
      applyBionicReading(document.body);
      document.body.dataset.bionicApplied = 'true';
    } else if (!isActive && document.body.dataset.bionicApplied) {
      window.location.reload(); 
    }
  }

  if (mode === 'ruler') {
    if (isActive) {
      if (!readingRuler) {
        readingRuler = document.createElement('div');
        readingRuler.className = 'neurolens-reading-ruler';
        document.body.appendChild(readingRuler);
      }
    } else {
      if (readingRuler) {
        readingRuler.remove();
        readingRuler = null;
      }
    }
  }

  if (mode === 'chat') {
    if (isActive) {
      renderChatWidget();
    } else {
      if (chatWidget) {
        chatWidget.remove();
        chatWidget = null;
      }
    }
  }

  if (mode === 'adhd') {
    if (isActive) {
      isAdhdCollapsed = false;
      const content = extractMainContent();
      chrome.runtime.sendMessage({ action: 'GENERATE_ADHD_SUMMARY', content: content });
      renderAdhdSummary({ loading: true });
    } else {
      renderAdhdSummary({ toggleOff: true });
    }
  }
}

function renderChatWidget() {
  if (chatWidget) return;
  chatWidget = document.createElement('div');
  chatWidget.className = 'neurolens-chat-widget';

  const header = document.createElement('div');
  header.className = 'neurolens-chat-header';
  header.innerHTML = `<div class="nl-title-text">💬 Ask NeuroLens</div>`;
  
  const closeBtn = document.createElement('button');
  closeBtn.innerText = '×';
  closeBtn.onclick = () => {
    chatWidget.remove();
    chatWidget = null;
    chrome.runtime.sendMessage({ action: 'SYNC_TOGGLE', mode: 'chat', value: false });
  };
  header.appendChild(closeBtn);

  chatMessagesContainer = document.createElement('div');
  chatMessagesContainer.className = 'neurolens-chat-messages';
  
  const initMsg = document.createElement('div');
  initMsg.className = 'neurolens-chat-msg ai';
  initMsg.innerText = "Hi! I've read this page. What would you like to know?";
  chatMessagesContainer.appendChild(initMsg);

  const inputContainer = document.createElement('div');
  inputContainer.className = 'neurolens-chat-input-container';

  const input = document.createElement('input');
  input.className = 'neurolens-chat-input';
  input.placeholder = 'Ask anything...';
  
  const sendBtn = document.createElement('button');
  sendBtn.className = 'neurolens-chat-send';
  sendBtn.innerText = 'Send →';

  const handleSend = () => {
    const text = input.value.trim();
    if (!text) return;
    
    addChatMessage(text, 'user');
    input.value = '';
    
    // Add loading
    const loadingId = 'loading-' + Date.now();
    const loadingMsg = document.createElement('div');
    loadingMsg.className = 'neurolens-chat-msg ai';
    loadingMsg.id = loadingId;
    loadingMsg.innerText = '...';
    chatMessagesContainer.appendChild(loadingMsg);
    chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;

    const content = extractMainContent();
    chrome.runtime.sendMessage({ action: 'CHAT_WITH_PAGE', prompt: text, content: content }, (response) => {
      document.getElementById(loadingId)?.remove();
      if (response && response.error) {
        addChatMessage('Error: ' + response.error, 'ai');
      } else if (response && response.data) {
        addChatMessage(response.data, 'ai');
      }
    });
  };

  sendBtn.onclick = handleSend;
  input.onkeypress = (e) => { if (e.key === 'Enter') handleSend(); };

  inputContainer.appendChild(input);
  inputContainer.appendChild(sendBtn);

  chatWidget.appendChild(header);
  chatWidget.appendChild(chatMessagesContainer);
  chatWidget.appendChild(inputContainer);
  document.body.appendChild(chatWidget);
}

function parseMarkdown(text) {
  if (!text) return '';
  
  // Escape HTML to prevent XSS
  let html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Bold
  html = html.replace(/\*\*([^\*\n]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/__([^\_\n]+)__/g, '<strong>$1</strong>');

  // Italic
  html = html.replace(/\*([^\*\n]+)\*/g, '<em>$1</em>');
  html = html.replace(/_([^\_\n]+)_/g, '<em>$1</em>');

  // Parse lists line by line
  const lines = html.split('\n');
  let inUl = false;
  let inOl = false;
  let listParsed = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const bulletMatch = line.match(/^(\s*)[-\*\+]\s+(.*)$/);
    const numberMatch = line.match(/^(\s*)\d+\.\s+(.*)$/);

    if (bulletMatch) {
      if (inOl) {
        listParsed.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        listParsed.push('<ul>');
        inUl = true;
      }
      listParsed.push(`<li>${bulletMatch[2]}</li>`);
    } else if (numberMatch) {
      if (inUl) {
        listParsed.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        listParsed.push('<ol>');
        inOl = true;
      }
      listParsed.push(`<li>${numberMatch[2]}</li>`);
    } else {
      if (inUl) {
        listParsed.push('</ul>');
        inUl = false;
      }
      if (inOl) {
        listParsed.push('</ol>');
        inOl = false;
      }
      listParsed.push(line);
    }
  }
  if (inUl) listParsed.push('</ul>');
  if (inOl) listParsed.push('</ol>');

  html = listParsed.join('\n');

  // Code blocks placeholder replacement
  const codeBlocks = [];
  html = html.replace(/```([\s\S]*?)```/g, (match, p1) => {
    const placeholder = `__CODE_BLOCK_PLACEHOLDER_${codeBlocks.length}__`;
    codeBlocks.push(`<pre><code>${p1}</code></pre>`);
    return placeholder;
  });

  // Inline code
  html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');

  // Simple newlines
  html = html.replace(/\n\n/g, '<br><br>').replace(/\n/g, '<br>');

  // Clean up <br> tags around block-level list elements
  html = html.replace(/<br>\s*(<\/?(ul|ol|li|pre|code)>)/g, '$1');
  html = html.replace(/(<\/?(ul|ol|li|pre|code)>)\s*<br>/g, '$1');

  // Restore code blocks
  codeBlocks.forEach((block, index) => {
    html = html.replace(`__CODE_BLOCK_PLACEHOLDER_${index}__`, block);
  });

  return html;
}

function addChatMessage(text, sender) {
  if (!chatMessagesContainer) return;
  const msg = document.createElement('div');
  msg.className = `neurolens-chat-msg ${sender}`;
  if (sender === 'ai') {
    msg.innerHTML = parseMarkdown(text);
  } else {
    msg.innerText = text;
  }
  chatMessagesContainer.appendChild(msg);
  chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
}

function applyBionicReading(element) {
  const IGNORE_TAGS = ['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'VIDEO', 'AUDIO'];
  for (let node of element.childNodes) {
    if (node.nodeType === 3) { 
      const text = node.nodeValue;
      if (text.trim().length > 0) {
        const words = text.split(/(\s+)/);
        const span = document.createElement('span');
        words.forEach(word => {
          if (word.trim().length > 0) {
            const mid = Math.ceil(word.length / 2);
            const first = word.substring(0, mid);
            const rest = word.substring(mid);
            const wSpan = document.createElement('span');
            wSpan.innerHTML = `<span class="neurolens-bionic-text">${first}</span>${rest}`;
            span.appendChild(wSpan);
          } else {
            span.appendChild(document.createTextNode(word));
          }
        });
        element.replaceChild(span, node);
      }
    } else if (node.nodeType === 1 && !IGNORE_TAGS.includes(node.tagName)) {
      applyBionicReading(node);
    }
  }
}

function handleTextSelection(e) {
  const selection = window.getSelection().toString().trim();
  if (selection.length > 5 && selection.length < 500) {
    if (!ttsButton) {
      ttsButton = document.createElement('button');
      ttsButton.className = 'neurolens-tts-btn';
      ttsButton.innerHTML = '🔊';
      document.body.appendChild(ttsButton);
    }
    ttsButton.style.left = `${e.pageX + 10}px`;
    ttsButton.style.top = `${e.pageY + 10}px`;
    
    ttsButton.onclick = () => {
      window.speechSynthesis.cancel();
      currentUtterance = new SpeechSynthesisUtterance(selection);
      currentUtterance.rate = 0.9;
      window.speechSynthesis.speak(currentUtterance);
    };
  } else if (ttsButton && e.target !== ttsButton) {
    ttsButton.remove();
    ttsButton = null;
  }
}

function showTooltip(data) {
  const tooltip = document.createElement('div');
  tooltip.className = 'neurolens-tooltip';
  tooltip.style.left = `${lastMouseX}px`;
  tooltip.style.top = `${lastMouseY + 15}px`;
  
  if (data.loading) {
    tooltip.innerHTML = `<div class="nl-tooltip-title">✨ Analyzing...</div><p class="nl-loading">Please wait...</p>`;
  } else if (data.error) {
    tooltip.innerHTML = `<div class="nl-tooltip-title">⚠️ Error</div><p>${data.error}</p>`;
  } else {
    tooltip.innerHTML = `<div class="nl-tooltip-title">${data.title || '💡 Info'}</div><p>${data.text}</p>`;
  }
  
  document.body.appendChild(tooltip);
  
  setTimeout(() => {
    document.addEventListener('click', function removeTooltip() {
      tooltip.remove();
      document.removeEventListener('click', removeTooltip);
    });
  }, 100);
}

function extractMainContent() {
  const elements = document.querySelectorAll('h1, h2, h3, p');
  let text = '';
  elements.forEach(el => {
    if (el.innerText.length > 20) text += el.innerText + '\n\n';
  });
  return text.substring(0, 8000);
}

function renderAdhdSummary(data) {
  if (data) {
    adhdData = data;
  }
  
  // Cleanup check
  if (!adhdData || adhdData.toggleOff) {
    adhdData = null;
    if (adhdContainer) {
      adhdContainer.remove();
      adhdContainer = null;
    }
    const collapsedPill = document.getElementById('neurolens-adhd-collapsed-pill');
    if (collapsedPill) collapsedPill.remove();
    return;
  }

  // Handle loading or error first
  if (adhdData.loading || adhdData.error) {
    if (!adhdContainer) {
      adhdContainer = document.createElement('div');
      adhdContainer.className = 'neurolens-adhd-container';
      document.body.prepend(adhdContainer);
    }
    
    const collapsedPill = document.getElementById('neurolens-adhd-collapsed-pill');
    if (collapsedPill) collapsedPill.remove();

    if (adhdData.loading) {
      adhdContainer.innerHTML = `
        <div class="nl-glass">
          <div class="nl-loading">
            <div class="nl-loading-spinner"></div>
            <span>🧠 Summarizing content...</span>
          </div>
        </div>
      `;
    } else {
      adhdContainer.innerHTML = `
        <div class="nl-glass">
          <h2 class="nl-title" style="color: #ef4444;">⚠️ NeuroLens Error</h2>
          <p style="color: #cbd5e1; font-size: 0.85rem; margin-top: 10px;">${adhdData.error}</p>
        </div>
      `;
    }
    return;
  }

  // Render main dashboard or collapsed pill
  if (isAdhdCollapsed) {
    if (adhdContainer) {
      adhdContainer.remove();
      adhdContainer = null;
    }

    let collapsedPill = document.getElementById('neurolens-adhd-collapsed-pill');
    if (!collapsedPill) {
      collapsedPill = document.createElement('div');
      collapsedPill.id = 'neurolens-adhd-collapsed-pill';
      collapsedPill.className = 'neurolens-adhd-collapsed';
      collapsedPill.innerHTML = `<span>🧠 Expand ADHD Summary</span>`;
      collapsedPill.onclick = () => {
        isAdhdCollapsed = false;
        renderAdhdSummary();
      };
      document.body.appendChild(collapsedPill);
    }
  } else {
    const collapsedPill = document.getElementById('neurolens-adhd-collapsed-pill');
    if (collapsedPill) collapsedPill.remove();

    if (!adhdContainer) {
      adhdContainer = document.createElement('div');
      adhdContainer.className = 'neurolens-adhd-container';
      document.body.prepend(adhdContainer);
    }

    const checklistHTML = adhdData.checklist.map(item => `<li><input type="checkbox"> <span>${item}</span></li>`).join('');

    adhdContainer.innerHTML = `
      <div class="nl-glass">
        <div class="nl-header-row">
          <h2 class="nl-title">🧠 NeuroLens ADHD Dashboard</h2>
          <button class="nl-collapse-btn" id="neurolens-adhd-collapse-trigger">Minimize</button>
        </div>
        <div class="nl-content-grid">
          <div>
            <h3 class="nl-subtitle">💡 Bullet Summary</h3>
            <div class="nl-summary">${adhdData.summary}</div>
          </div>
          <div>
            <h3 class="nl-subtitle">✅ Action Items</h3>
            <ul class="nl-checklist">${checklistHTML}</ul>
          </div>
        </div>
      </div>
    `;

    document.getElementById('neurolens-adhd-collapse-trigger').onclick = () => {
      isAdhdCollapsed = true;
      renderAdhdSummary();
    };
  }
}

// Initialize modes from storage on load
chrome.storage.local.get(['modes'], (result) => {
  if (result.modes) {
    Object.keys(result.modes).forEach(mode => {
      if (result.modes[mode]) {
        handleModeToggle(mode, true);
      }
    });
  }
});
