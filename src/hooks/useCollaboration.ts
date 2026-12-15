import { useCallback, useEffect, useRef, useState } from 'react';
import { JGI_SAMPLE_MANUSCRIPT } from '../data/jgiSampleManuscript';
import type {
  CollaboratorPresence,
  FormattingStyle,
  ManuscriptDocument,
  ReviewComment,
} from '../types/manuscript';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

interface UseCollaborationOptions {
  initialRoomId: string;
  initialUserName: string;
}

export function useCollaboration({ initialRoomId, initialUserName }: UseCollaborationOptions) {
  const [roomId, setRoomId] = useState(initialRoomId);
  const [userName, setUserName] = useState(initialUserName);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [clientId, setClientId] = useState<string>('');
  const [document, setDocument] = useState<ManuscriptDocument>(JGI_SAMPLE_MANUSCRIPT);
  const [style, setStyle] = useState<FormattingStyle>('jgi-submission');
  const [collaborators, setCollaborators] = useState<CollaboratorPresence[]>([]);
  const [comments, setComments] = useState<ReviewComment[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const isUnmountedRef = useRef(false);

  useEffect(() => {
    isUnmountedRef.current = false;

    const connect = () => {
      if (isUnmountedRef.current) return;
      if (
        !window.location.host ||
        (window.location.protocol !== 'https:' && window.location.protocol !== 'http:')
      ) {
        setStatus('offline');
        return;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/collab?room=${encodeURIComponent(roomId)}&name=${encodeURIComponent(userName)}`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        setStatus('offline');
        return;
      }
      wsRef.current = ws;
      setStatus('connecting');

      ws.onopen = () => {
        if (!isUnmountedRef.current) setStatus('connected');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'room:init' && msg.room) {
            setClientId(msg.clientId || '');
            setDocument(msg.room.document);
            setStyle(msg.room.style);
            setCollaborators(msg.room.collaborators || []);
            setComments(msg.room.comments || []);
          } else if (msg.type === 'document:update' && msg.document) {
            setDocument(msg.document);
          } else if (msg.type === 'style:change' && msg.style) {
            setStyle(msg.style);
          } else if (msg.type === 'presence:update' && Array.isArray(msg.collaborators)) {
            setCollaborators(msg.collaborators);
          } else if (msg.type === 'comment:add' && msg.comment) {
            setComments((prev) => (prev.some((c) => c.id === msg.comment.id) ? prev : [msg.comment, ...prev]));
          } else if (msg.type === 'comment:toggle' && msg.commentId) {
            setComments((prev) =>
              prev.map((c) => (c.id === msg.commentId ? { ...c, resolved: msg.resolved } : c))
            );
          }
        } catch (err) {
          console.error('Collab message parse failed:', err);
        }
      };

      ws.onclose = () => {
        if (isUnmountedRef.current) return;
        setStatus('reconnecting');
        reconnectTimerRef.current = window.setTimeout(connect, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      isUnmountedRef.current = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [roomId, userName]);

  const sendPayload = useCallback((payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const updateDocument = useCallback(
    (updater: ManuscriptDocument | ((prev: ManuscriptDocument) => ManuscriptDocument)) => {
      setDocument((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        const stamped = { ...next, updatedAt: new Date().toISOString() };
        sendPayload({ type: 'document:update', document: stamped });
        return stamped;
      });
    },
    [sendPayload]
  );

  const changeStyle = useCallback(
    (nextStyle: FormattingStyle) => {
      setStyle(nextStyle);
      sendPayload({ type: 'style:change', style: nextStyle });
    },
    [sendPayload]
  );

  const addComment = useCallback(
    (sectionId: string, sectionLabel: string, text: string) => {
      const me = collaborators.find((c) => c.clientId === clientId);
      const comment: ReviewComment = {
        id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sectionId,
        sectionLabel,
        authorName: userName,
        authorColor: me?.color || '#4F46E5',
        text: text.trim(),
        resolved: false,
        createdAt: new Date().toISOString(),
      };
      setComments((prev) => [comment, ...prev]);
      sendPayload({ type: 'comment:add', comment });
    },
    [clientId, collaborators, sendPayload, userName]
  );

  const toggleComment = useCallback(
    (commentId: string) => {
      setComments((prev) => prev.map((c) => (c.id === commentId ? { ...c, resolved: !c.resolved } : c)));
      sendPayload({ type: 'comment:toggle', commentId });
    },
    [sendPayload]
  );

  const focusSection = useCallback(
    (sectionId: string) => {
      sendPayload({ type: 'cursor:focus', sectionId });
    },
    [sendPayload]
  );

  return {
    roomId,
    setRoomId,
    userName,
    setUserName,
    status,
    clientId,
    document,
    style,
    collaborators,
    comments,
    updateDocument,
    changeStyle,
    addComment,
    toggleComment,
    focusSection,
  };
}
