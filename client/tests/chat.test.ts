import { configureStore } from '@reduxjs/toolkit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBackendStatus, fetchModels, modelLabel } from '../api';
import reducer, { addMessage, createNewConversation, sendChatMessageStream, setAvailableModels, setSelectedModel } from '../chatSlice';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const events = (...list: object[]) => new Response(list.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''));

async function send(response: () => Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(response);
  vi.stubGlobal('fetch', fetchMock);
  const store = configureStore({ reducer: { chat: reducer } });
  store.dispatch(createNewConversation());
  const conversationId = store.getState().chat.activeConversationId!;
  store.dispatch(addMessage({
    conversationId,
    message: { id: '1', sender: 'User', text: 'Hello', timestamp: new Date().toISOString() },
  }));
  await store.dispatch(sendChatMessageStream({ message: 'Hello' }));
  const { chat } = store.getState();
  return { chat, messages: chat.conversations[0].messages, fetchMock };
}

afterEach(() => vi.unstubAllGlobals());

describe('sending a message', () => {
  it('streams the reply and does not repeat the new message in the history', async () => {
    const { chat, messages, fetchMock } = await send(async () => events({ chunk: 'Hi' }, { done: true }));
    expect(chat.error).toBeNull();
    expect(messages.map((m) => m.text)).toEqual(['Hello', 'Hi']);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.history).toEqual([]);
  });

  it('says the server cannot be reached', async () => {
    const { chat, messages } = await send(async () => {
      throw new TypeError('fetch failed');
    });
    expect(chat.error).toContain('Cannot reach the server');
    expect(messages).toHaveLength(1);
  });

  it("shows the server's explanation", async () => {
    const { chat } = await send(async () => json({ detail: 'The server has no API key.' }, 503));
    expect(chat.error).toBe('The server has no API key.');
  });

  it('shows an error sent during the stream and removes the empty reply', async () => {
    const { chat, messages } = await send(async () => events({ error: 'Quota reached.' }));
    expect(chat.error).toBe('Quota reached.');
    expect(messages).toHaveLength(1);
    expect(chat.isLoading).toBe(false);
  });

  it('keeps partial text when the stream is cut off', async () => {
    const { chat, messages } = await send(async () => events({ chunk: 'Part' }));
    expect(chat.error).toContain('connection to the server was lost');
    expect(messages[1]).toMatchObject({ text: 'Part', isStreaming: false });
  });
});

describe('backend status', () => {
  const statusFor = (response: () => Promise<Response>) => {
    vi.stubGlobal('fetch', vi.fn(response));
    return fetchBackendStatus();
  };

  it('is online when the server has a key', async () => {
    expect(await statusFor(async () => json({ api_key_configured: true }))).toBe('online');
  });

  it('reports a missing key', async () => {
    expect(await statusFor(async () => json({ api_key_configured: false }))).toBe('no-key');
  });

  it('is online without a key when a local model is installed', async () => {
    expect(await statusFor(async () => json({ api_key_configured: false, local_models: 1 }))).toBe('online');
  });

  it('is offline when the request fails', async () => {
    expect(await statusFor(async () => { throw new TypeError('fetch failed'); })).toBe('offline');
  });
});

describe('choosing a model', () => {
  const chatStore = () => {
    const store = configureStore({ reducer: { chat: reducer } });
    store.dispatch(createNewConversation());
    return store;
  };

  it('reads the model names from the server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json([{ name: 'local/seer:4b' }])));
    expect(await fetchModels()).toEqual(['local/seer:4b']);
  });

  it('returns nothing when the list cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({}, 500)));
    expect(await fetchModels()).toEqual([]);
  });

  it('switches to a local model when the hosted ones are not available', () => {
    const store = chatStore();
    store.dispatch(setAvailableModels(['local/seer:4b']));
    const { chat } = store.getState();
    expect(chat.selectedModel).toBe('local/seer:4b');
    expect(chat.conversations[0].model).toBe('local/seer:4b');
  });

  it('never moves a local chat to a hosted model by itself', () => {
    const store = chatStore();
    store.dispatch(setAvailableModels(['hosted', 'local/seer:4b']));
    store.dispatch(setSelectedModel('local/seer:4b'));
    store.dispatch(setAvailableModels(['hosted']));
    expect(store.getState().chat.selectedModel).toBe('local/seer:4b');
  });

  it('keeps the current list when the server sends none', () => {
    const store = chatStore();
    const before = store.getState().chat.availableModels;
    store.dispatch(setAvailableModels([]));
    expect(store.getState().chat.availableModels).toEqual(before);
  });

  it('labels local models', () => {
    expect(modelLabel('local/seer:4b')).toBe('seer:4b (local)');
    expect(modelLabel('hosted')).toBe('hosted');
  });
});
