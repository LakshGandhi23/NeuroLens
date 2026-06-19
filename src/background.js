import { GoogleGenerativeAI } from '@google/generative-ai';

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'GENERATE_ADHD_SUMMARY') {
    handleAdhdSummary(request.content, sender.tab.id);
    return true; 
  }

  if (request.action === 'ANALYZE_PAGE') {
    handlePageAnalysis(request.content)
      .then(data => sendResponse({ data }))
      .catch(err => sendResponse({ error: err.message }));
    return true; 
  }

  if (request.action === 'CHAT_WITH_PAGE') {
    handleChat(request.prompt, request.content)
      .then(data => sendResponse({ data }))
      .catch(err => sendResponse({ error: err.message }));
    return true;
  }
});

async function getGeminiModel() {
  const data = await chrome.storage.local.get(['geminiApiKey']);
  if (!data.geminiApiKey) {
    throw new Error('Gemini API Key is not set. Please configure it in NeuroLens settings.');
  }
  const genAI = new GoogleGenerativeAI(data.geminiApiKey);
  return genAI.getGenerativeModel({ model: 'gemini-flash-latest' });
}

async function handleAdhdSummary(content, tabId) {
  try {
    const model = await getGeminiModel();
    const prompt = `
      You are an AI assistant helping a user with ADHD read a webpage.
      Extract the main points and create a concise summary.
      Also create an actionable checklist based on any tasks, deadlines, or actionable items mentioned.
      Return ONLY a JSON object in this exact format:
      {
        "summary": "2-3 sentences summarizing the page",
        "checklist": ["Actionable item 1", "Actionable item 2"]
      }

      Content:
      ${content.substring(0, 5000)}
    `;

    const result = await model.generateContent(prompt);
    const text = result.response.text();
    const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
    const data = JSON.parse(jsonStr);

    chrome.tabs.sendMessage(tabId, {
      action: 'ADHD_SUMMARY_READY',
      data: data
    });
  } catch (error) {
    console.error('ADHD Summary Error:', error);
    chrome.tabs.sendMessage(tabId, {
      action: 'ADHD_SUMMARY_READY',
      data: { error: error.message }
    });
  }
}

async function handlePageAnalysis(content) {
  const model = await getGeminiModel();
  const prompt = `
    Analyze this webpage content for cognitive accessibility (ADHD, Dyslexia, general focus).
    Give a score out of 100 for each.
    Provide a list of 2-3 specific problems and 2-3 recommendations.
    Return ONLY a JSON object in this exact format:
    {
      "adhdScore": 85,
      "dyslexiaScore": 70,
      "overallScore": 78,
      "problems": ["Problem 1", "Problem 2"],
      "recommendations": ["Recommendation 1", "Recommendation 2"]
    }

    Content:
    ${content.substring(0, 5000)}
  `;

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
  return JSON.parse(jsonStr);
}

async function handleChat(promptText, content) {
  const model = await getGeminiModel();
  const prompt = `
    You are an AI reading assistant. Answer the user's question based strictly on the following webpage content.
    Keep your answer concise, helpful, and easy to read.

    Webpage Content:
    ${content.substring(0, 5000)}

    User's Question:
    ${promptText}
  `;

  const result = await model.generateContent(prompt);
  return result.response.text();
}

// Context Menu Setup
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "neurolens-eli5",
    title: "NeuroLens: Explain Like I'm 5",
    contexts: ["selection"]
  });

  chrome.contextMenus.create({
    id: "neurolens-describe-image",
    title: "NeuroLens: Describe Image",
    contexts: ["image"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "neurolens-eli5" && info.selectionText) {
    handleVocabSimplifier(info.selectionText, tab.id);
  }
  if (info.menuItemId === "neurolens-describe-image" && info.srcUrl) {
    handleImageDescribe(info.srcUrl, tab.id);
  }
});

async function handleVocabSimplifier(textToSimplify, tabId) {
  chrome.tabs.sendMessage(tabId, {
    action: 'SHOW_TOOLTIP',
    data: { loading: true }
  });

  try {
    const model = await getGeminiModel();
    const prompt = `
      You are an expert teacher. Take the following text and explain it as simply as possible, 
      like you are explaining it to a 5-year-old (ELI5). Keep it to 1-2 short sentences.
      
      Text: "${textToSimplify.substring(0, 1000)}"
    `;

    const result = await model.generateContent(prompt);
    chrome.tabs.sendMessage(tabId, {
      action: 'SHOW_TOOLTIP',
      data: { title: '💡 Simplified (ELI5)', text: result.response.text().trim() }
    });
  } catch (error) {
    chrome.tabs.sendMessage(tabId, {
      action: 'SHOW_TOOLTIP',
      data: { error: error.message }
    });
  }
}

async function handleImageDescribe(imageUrl, tabId) {
  chrome.tabs.sendMessage(tabId, {
    action: 'SHOW_TOOLTIP',
    data: { loading: true }
  });

  try {
    const model = await getGeminiModel();
    
    // Fetch the image as a blob
    const response = await fetch(imageUrl);
    const blob = await response.blob();
    
    // Convert blob to base64
    const base64data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

    const prompt = "Describe exactly what is happening in this image in 1 to 2 clear sentences.";
    
    const imagePart = {
      inlineData: {
        data: base64data,
        mimeType: blob.type
      }
    };

    const result = await model.generateContent([prompt, imagePart]);
    chrome.tabs.sendMessage(tabId, {
      action: 'SHOW_TOOLTIP',
      data: { title: '🖼️ Image Description', text: result.response.text().trim() }
    });
  } catch (error) {
    chrome.tabs.sendMessage(tabId, {
      action: 'SHOW_TOOLTIP',
      data: { error: "Could not describe this image. " + error.message }
    });
  }
}
