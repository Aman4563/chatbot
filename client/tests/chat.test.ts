import { configureStore } from '@reduxjs/toolkit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBackendStatus } from '../api';
import reducer, { addMessage, createNewConversation, sendChatMessageStream } from '../chatSlice';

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

  it('is offline when the request fails', async () => {
    expect(await statusFor(async () => { throw new TypeError('fetch failed'); })).toBe('offline');
  });
});
