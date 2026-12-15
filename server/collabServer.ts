import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import crypto from 'crypto';
import { JGI_SAMPLE_MANUSCRIPT } from '../src/data/jgiSampleManuscript.ts';
import type {
  CollaboratorPresence,
  CollabRoomState,
  FormattingStyle,
  ManuscriptDocument,
  ReviewComment,
} from '../src/types/manuscript.ts';

interface ClientMeta {
  ws: WebSocket;
  roomId: string;
  clientId: string;
  name: string;
  color: string;
}

const COLLAB_COLORS = ['#4F46E5', '#0D9488', '#D97706', '#E11D48', '#7C3AED', '#0284C7'];

const rooms = new Map<string, CollabRoomState>();
const roomClients = new Map<string, Map<string, ClientMeta>>();

function getOrCreateRoom(roomId: string): CollabRoomState {
  let existing = rooms.get(roomId);
  if (!existing) {
    existing = {
      roomId,
      style: 'jgi-submission',
      document: structuredClone(JGI_SAMPLE_MANUSCRIPT),
      collaborators: [],
      comments: [
        {
          id: 'cmt-init-1',
          sectionId: 'sec-background',
          sectionLabel: 'INTRODUCTION',
          authorName: 'Dr. Herviana (Reviewer)',
          authorColor: '#0D9488',
          text: 'Pastikan sitasi 10–15 sudah sinkron dengan daftar pustaka Vancouver sebelum ekspor DOCX JGI.',
          resolved: false,
          createdAt: '2026-12-15T06:30:00.000Z',
        },
      ],
    };
    rooms.set(roomId, existing);
  }
  return existing;
}

function broadcastToRoom(roomId: string, payload: unknown, excludeClientId?: string) {
  const clients = roomClients.get(roomId);
  if (!clients) return;
  const serialized = JSON.stringify(payload);
  for (const [id, meta] of clients.entries()) {
    if (id !== excludeClientId && meta.ws.readyState === WebSocket.OPEN) {
      meta.ws.send(serialized);
    }
  }
}

function syncPresenceList(roomId: string) {
  const room = rooms.get(roomId);
  const clients = roomClients.get(roomId);
  if (!room || !clients) return;
  const list: CollaboratorPresence[] = Array.from(clients.values()).map((c) => ({
    clientId: c.clientId,
    name: c.name,
    color: c.color,
    joinedAt: new Date().toISOString(),
  }));
  room.collaborators = list;
  broadcastToRoom(roomId, { type: 'presence:update', collaborators: list });
}

export function attachCollaborationWebSocket(server: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost:3000');
    if (reqUrl.pathname !== '/ws/collab') {
      return; // Ignore non-collab upgrades
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws, request) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost:3000');
    const roomId = (reqUrl.searchParams.get('room') || 'jgi-studio-main').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'jgi-studio-main';
    const userName = (reqUrl.searchParams.get('name') || 'Peneliti').trim().slice(0, 32) || 'Peneliti';
    const clientId = crypto.randomUUID().slice(0, 8);

    const room = getOrCreateRoom(roomId);
    if (!roomClients.has(roomId)) {
      roomClients.set(roomId, new Map());
    }
    const clients = roomClients.get(roomId)!;
    const color = COLLAB_COLORS[clients.size % COLLAB_COLORS.length];

    const meta: ClientMeta = { ws, roomId, clientId, name: userName, color };
    clients.set(clientId, meta);
    syncPresenceList(roomId);

    // Send initial authoritative room state to newly connected client
    ws.send(
      JSON.stringify({
        type: 'room:init',
        clientId,
        room,
      })
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        if (msg.type === 'document:update' && msg.document) {
          const nextDoc = msg.document as ManuscriptDocument;
          nextDoc.updatedAt = new Date().toISOString();
          room.document = nextDoc;
          broadcastToRoom(roomId, { type: 'document:update', document: nextDoc, senderId: clientId }, clientId);
        } else if (msg.type === 'style:change' && typeof msg.style === 'string') {
          room.style = msg.style as FormattingStyle;
          broadcastToRoom(roomId, { type: 'style:change', style: room.style, senderId: clientId }, clientId);
        } else if (msg.type === 'comment:add' && msg.comment) {
          const incoming = msg.comment as ReviewComment;
          if (!room.comments.some((c) => c.id === incoming.id)) {
            room.comments.unshift(incoming);
            broadcastToRoom(roomId, { type: 'comment:add', comment: incoming });
          }
        } else if (msg.type === 'comment:toggle' && typeof msg.commentId === 'string') {
          const target = room.comments.find((c) => c.id === msg.commentId);
          if (target) {
            target.resolved = !target.resolved;
            broadcastToRoom(roomId, { type: 'comment:toggle', commentId: target.id, resolved: target.resolved });
          }
        } else if (msg.type === 'cursor:focus' && typeof msg.sectionId === 'string') {
          const existingCollab = room.collaborators.find((c) => c.clientId === clientId);
          if (existingCollab) {
            existingCollab.activeSectionId = msg.sectionId;
            broadcastToRoom(roomId, { type: 'presence:update', collaborators: room.collaborators });
          }
        }
      } catch (err) {
        console.error('WebSocket message error:', err);
      }
    });

    ws.on('close', () => {
      clients.delete(clientId);
      syncPresenceList(roomId);
    });
  });

  return wss;
}
