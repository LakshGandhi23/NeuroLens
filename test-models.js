import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI('AIzaSyANDFNoK9vnAdB-KCcUwVQHfw5GkU4eA6g');

async function listModels() {
  try {
    // We can fetch via REST API since the SDK might not expose listModels easily
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=AIzaSyANDFNoK9vnAdB-KCcUwVQHfw5GkU4eA6g`);
    const data = await response.json();
    console.log(JSON.stringify(data.models.map(m => m.name), null, 2));
  } catch (e) {
    console.error(e);
  }
}

listModels();
