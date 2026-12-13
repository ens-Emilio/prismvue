import { describe, it, expect, vi } from 'vitest';
import * as Y from 'yjs';
import {
  CollaborationManager,
  InMemoryAwareness,
  PresenceManager,
  LocalIdentityStore,
  FocusModeController,
  FollowController,
  broadcastBringEveryoneHere,
  getParticipantInitials,
  YjsVfsSync,
  exportCollabSessionAsProject,
  RoomPermissionManager,
  canEdit,
  canManageRoom,
  generateShortRoomCode,
  createInviteLink,
  validateInviteToken,
  parseInviteLink,
  ClassroomModeController,
  InlineCommentStore,
  RoomChatStore,
  parseMentions,
  parseFileLineReferences,
  ActivityLogStore,
  CollabNotificationGenerator,
  ConnectionStateMachine,
  ExponentialBackoffReconnector,
  PreviewRouteSync,
  SharedDiagnosticsStore,
  LatencyMonitor,
  type StorageLike,
  type BringHereEvent,
  type FollowTargetViewport,
  type CollabToast,
} from '../index';

function syncDocs(docA: Y.Doc, docB: Y.Doc): void {
  const stateA = Y.encodeStateAsUpdate(docA);
  const stateB = Y.encodeStateAsUpdate(docB);
  Y.applyUpdate(docB, stateA);
  Y.applyUpdate(docA, stateB);
}

describe('Phase 7 — @prismvue/collab (F151–F167, F171–F175)', () => {
  describe('Backward compatibility', () => {
    it('keeps CollaborationManager static color generator and instance methods intact', () => {
      const mgr = new CollaborationManager();
      expect(mgr.isConnected()).toBe(false);
      expect(mgr.getDocument()).toBeInstanceOf(Y.Doc);
      expect(CollaborationManager.generateUserColor('alice')).toMatch(/^#[0-9A-F]{6}$/i);
    });
  });

  describe('F151, F152, F154, F155, F156, F172, F174 — Presence, Follow, Bring Here, Identity & Focus', () => {
    it('F151 & F152: syncs remote cursors and selections with name and unique color', () => {
      const awareness = new InMemoryAwareness(1);
      const presence = new PresenceManager(awareness, {
        initialIdentity: { userId: 'u1', userName: 'Alice Dev', userColor: '#FF6B6B' },
      });

      presence.setCursor({ line: 10, column: 4, filePath: 'src/App.vue' });
      presence.setSelection({ from: 20, to: 45, filePath: 'src/App.vue' });

      // Simulate remote peer in awareness
      awareness.setRemoteState(2, {
        user: {
          userId: 'u2',
          userName: 'Bob Designer',
          userColor: '#4ECDC4',
          activeFile: 'src/App.vue',
          cursor: { line: 22, column: 8, filePath: 'src/App.vue' },
          selection: { from: 100, to: 140, filePath: 'src/App.vue' },
          lastActive: Date.now(),
        },
      });

      const visible = presence.getVisibleRemoteCursors('src/App.vue');
      expect(visible).toHaveLength(1);
      expect(visible[0]?.userName).toBe('Bob Designer');
      expect(visible[0]?.userColor).toBe('#4ECDC4');
      expect(visible[0]?.cursor).toEqual({ line: 22, column: 8, filePath: 'src/App.vue' });
      expect(visible[0]?.selection).toEqual({ from: 100, to: 140, filePath: 'src/App.vue' });

      // Different file returns no remote cursors for that file
      expect(presence.getVisibleRemoteCursors('src/Other.vue')).toHaveLength(0);

      presence.destroy();
    });

    it('F154: lists active participants with initials and current file', () => {
      expect(getParticipantInitials('Maria Clara')).toBe('MC');
      expect(getParticipantInitials('Zens')).toBe('ZE');
      expect(getParticipantInitials('   ')).toBe('?');

      const awareness = new InMemoryAwareness(10);
      const presence = new PresenceManager(awareness, {
        initialIdentity: { userId: 'u1', userName: 'Ana Paula', userColor: '#FF6B6B' },
      });
      presence.setActiveFile('src/Home.vue');

      awareness.setRemoteState(20, {
        user: {
          userId: 'u2',
          userName: 'Carlos',
          userColor: '#45B7D1',
          activeFile: 'src/Counter.vue',
          lastActive: Date.now(),
        },
      });

      const participants = presence.getParticipants();
      expect(participants).toHaveLength(2);
      const ana = participants.find((p) => p.userId === 'u1');
      const carlos = participants.find((p) => p.userId === 'u2');
      expect(ana?.initials).toBe('AP');
      expect(ana?.activeFile).toBe('src/Home.vue');
      expect(ana?.isLocal).toBe(true);
      expect(carlos?.initials).toBe('CA');
      expect(carlos?.activeFile).toBe('src/Counter.vue');
      expect(carlos?.isLocal).toBe(false);

      presence.destroy();
    });

    it('F155: FollowController tracks followed participant file/scroll and unfollows when they leave', () => {
      const awareness = new InMemoryAwareness(1);
      const presence = new PresenceManager(awareness, {
        initialIdentity: { userId: 'u1', userName: 'Viewer', userColor: '#FF6B6B' },
      });

      const viewports: FollowTargetViewport[] = [];
      presence.followController.onViewportSync((vp) => viewports.push(vp));
      presence.followController.follow('u2');

      awareness.setRemoteState(2, {
        user: {
          userId: 'u2',
          userName: 'Leader',
          userColor: '#4ECDC4',
          activeFile: 'src/App.vue',
          cursor: { line: 15, column: 2 },
          scroll: { top: 320, firstVisibleLine: 12 },
          lastActive: Date.now(),
        },
      });

      expect(viewports).toHaveLength(1);
      expect(viewports[0]?.activeFile).toBe('src/App.vue');
      expect(viewports[0]?.scroll?.top).toBe(320);

      // Leader switches file
      awareness.setRemoteState(2, {
        user: {
          userId: 'u2',
          userName: 'Leader',
          userColor: '#4ECDC4',
          activeFile: 'src/store.ts',
          scroll: { top: 0, firstVisibleLine: 1 },
          lastActive: Date.now(),
        },
      });
      expect(viewports).toHaveLength(2);
      expect(viewports[1]?.activeFile).toBe('src/store.ts');

      // Leader leaves -> auto-unfollow
      awareness.removeRemoteState(2);
      expect(presence.followController.isFollowing()).toBe(false);

      presence.destroy();
    });

    it('F156: broadcasts and receives Bring Everyone Here events', () => {
      const awareness = new InMemoryAwareness(1);
      const presence = new PresenceManager(awareness, {
        initialIdentity: { userId: 'u1', userName: 'Listener', userColor: '#FF6B6B' },
      });

      const received: BringHereEvent[] = [];
      presence.onBringHere((ev) => received.push(ev));

      // Local broadcast helper writes to awareness
      const localEv = broadcastBringEveryoneHere(awareness, {
        fromUserId: 'u1',
        fromUserName: 'Listener',
        filePath: 'src/Main.vue',
        line: 42,
      });
      expect(localEv.filePath).toBe('src/Main.vue');
      expect(awareness.getLocalState()?.bringHere.line).toBe(42);

      // Remote host broadcasts Bring Everyone Here
      awareness.setRemoteState(99, {
        bringHere: {
          fromUserId: 'host-1',
          fromUserName: 'Host',
          filePath: 'src/Buggy.vue',
          line: 88,
          column: 5,
          timestamp: Date.now(),
        },
      });

      expect(received).toHaveLength(1);
      expect(received[0]?.filePath).toBe('src/Buggy.vue');
      expect(received[0]?.line).toBe(88);

      presence.destroy();
    });

    it('F172: LocalIdentityStore persists configurable name & color without login', () => {
      const backing = new Map<string, string>();
      const storage: StorageLike = {
        getItem: (k) => backing.get(k) ?? null,
        setItem: (k, v) => {
          backing.set(k, v);
        },
      };

      const store1 = new LocalIdentityStore({ storage });
      const initial = store1.getIdentity();
      expect(initial.userId).toMatch(/^guest-/);
      expect(initial.userName.length).toBeGreaterThan(0);

      store1.updateIdentity({ userName: 'Custom Dev', userColor: '#8338EC' });

      // Reload from same storage -> persists without login
      const store2 = new LocalIdentityStore({ storage });
      expect(store2.getIdentity().userName).toBe('Custom Dev');
      expect(store2.getIdentity().userColor).toBe('#8338EC');
      expect(store2.getIdentity().userId).toBe(initial.userId);
    });

    it('F174: FocusModeController hides remote cursors without disconnecting', () => {
      const focus = new FocusModeController(false);
      expect(focus.shouldRenderRemoteCursors()).toBe(true);
      focus.toggle();
      expect(focus.isEnabled()).toBe(true);
      expect(focus.shouldRenderRemoteCursors()).toBe(false);

      const awareness = new InMemoryAwareness(1);
      const presence = new PresenceManager(awareness, {
        initialIdentity: { userId: 'u1', userName: 'Me', userColor: '#FF6B6B' },
      });
      awareness.setRemoteState(2, {
        user: {
          userId: 'u2',
          userName: 'Peer',
          userColor: '#4ECDC4',
          activeFile: 'src/App.vue',
          cursor: { line: 3, column: 1 },
          lastActive: Date.now(),
        },
      });

      expect(presence.getVisibleRemoteCursors()).toHaveLength(1);
      presence.focusMode.setEnabled(true);
      // Still connected & participants still tracked, but remote cursors hidden
      expect(presence.getParticipants()).toHaveLength(2);
      expect(presence.getVisibleRemoteCursors()).toHaveLength(0);

      presence.destroy();
    });
  });

  describe('F153 & F173 — YjsVfsSync & Local Project Export', () => {
    it('F153: syncs file create, edit, rename, and delete across two Y.Docs', () => {
      const docA = new Y.Doc();
      const docB = new Y.Doc();
      const vfsA = new YjsVfsSync(docA);
      const vfsB = new YjsVfsSync(docB);

      const eventsB: string[] = [];
      vfsB.onChange((ev) => eventsB.push(`${ev.type}:${ev.path}`));

      vfsA.createFile('src/App.vue', '<template>Hello</template>', 'alice');
      syncDocs(docA, docB);
      expect(vfsB.getFile('src/App.vue')).toBe('<template>Hello</template>');

      vfsA.applyEdit('src/App.vue', 10, 5, 'PrismVue', 'alice');
      syncDocs(docA, docB);
      expect(vfsB.getFile('src/App.vue')).toBe('<template>PrismVue</template>');

      expect(vfsA.renameFile('src/App.vue', 'src/Main.vue', 'alice')).toBe(true);
      syncDocs(docA, docB);
      expect(vfsB.hasFile('src/App.vue')).toBe(false);
      expect(vfsB.getFile('src/Main.vue')).toBe('<template>PrismVue</template>');

      expect(vfsA.deleteFile('src/Main.vue', 'alice')).toBe(true);
      syncDocs(docA, docB);
      expect(vfsB.listFiles()).toEqual([]);
      expect(eventsB.length).toBeGreaterThan(0);

      vfsA.destroy();
      vfsB.destroy();
    });

    it('F173: exports current collaborative session as a standalone local project', () => {
      const doc = new Y.Doc();
      const vfs = new YjsVfsSync(doc);
      vfs.loadFromSnapshot(
        {
          'src/App.vue': '<template><h1>Live</h1></template>',
          'src/main.ts': 'console.log("hi")',
        },
        'alice'
      );

      const exported = exportCollabSessionAsProject(vfs, {
        projectName: 'My Forked Session',
        roomName: 'room-xyz',
        exportedBy: 'alice',
        includeMetadata: true,
      });

      expect(exported.id).toMatch(/^local-my-forked-session-/);
      expect(exported.name).toBe('My Forked Session');
      expect(exported.fileCount).toBe(2);
      expect(exported.totalBytes).toBeGreaterThan(20);
      expect(exported.files['src/App.vue']).toBe('<template><h1>Live</h1></template>');
      expect(exported.sourceRoom).toBe('room-xyz');
      expect(exported.fileMetadata?.['src/main.ts']?.language).toBe('typescript');

      vfs.destroy();
    });
  });

  describe('F157, F158, F167 — Permissions, Invite Links & Classroom Mode', () => {
    it('F157: enforces host/editor/viewer roles and host-only management', () => {
      expect(canEdit('host')).toBe(true);
      expect(canEdit('editor')).toBe(true);
      expect(canEdit('viewer')).toBe(false);
      expect(canManageRoom('host')).toBe(true);
      expect(canManageRoom('editor')).toBe(false);

      const doc = new Y.Doc();
      const perms = new RoomPermissionManager({
        doc,
        hostUserId: 'host-1',
        defaultRole: 'viewer',
      });

      expect(perms.canUserManageRoom('host-1')).toBe(true);
      expect(perms.canUserEdit('guest-1')).toBe(false);

      // Non-host cannot promote
      expect(perms.setRole('guest-1', 'guest-1', 'editor')).toBe(false);

      // Host promotes guest-1 to editor
      expect(perms.setRole('host-1', 'guest-1', 'editor')).toBe(true);
      expect(perms.canUserEdit('guest-1')).toBe(true);

      // Host transfers ownership
      expect(perms.transferHost('host-1', 'guest-1')).toBe(true);
      expect(perms.getRole('guest-1')).toBe('host');
      expect(perms.getRole('host-1')).toBe('editor');

      perms.destroy();
    });

    it('F158: generates short room codes and creates/validates expiring invite links', () => {
      const code = generateShortRoomCode({ prefix: 'PRISM', segments: 1, segmentLength: 4 });
      expect(code).toMatch(/^PRISM-[A-HJ-NP-Z2-9]{4}$/);

      const now = 1_700_000_000_000;
      const invite = createInviteLink({
        baseUrl: 'https://prismvue.dev/play',
        roomId: 'room-42',
        role: 'editor',
        createdBy: 'host-1',
        ttlMs: 60_000,
        secret: 'super-secret-key',
        now,
      });

      const parsed = parseInviteLink(invite.url);
      expect(parsed.roomCode).toBe(invite.roomCode);
      expect(parsed.token).toBe(invite.token);

      // Valid before expiration
      const ok = validateInviteToken(invite.token, 'super-secret-key', {
        expectedRoomId: 'room-42',
        now: now + 30_000,
      });
      expect(ok.valid).toBe(true);
      expect(ok.payload?.role).toBe('editor');

      // Expired after TTL
      const expired = validateInviteToken(invite.token, 'super-secret-key', {
        now: now + 120_000,
      });
      expect(expired.valid).toBe(false);
      expect(expired.reason).toBe('expired');

      // Wrong secret rejected
      const badSig = validateInviteToken(invite.token, 'wrong-secret', { now });
      expect(badSig.valid).toBe(false);
      expect(badSig.reason).toBe('invalid-signature');
    });

    it('F167: ClassroomModeController restricts editing to instructor and granted speakers', () => {
      const doc = new Y.Doc();
      const perms = new RoomPermissionManager({ doc, hostUserId: 'teacher', defaultRole: 'editor' });
      const classroom = new ClassroomModeController(perms, { doc });

      expect(classroom.canUserEditNow('student-1')).toBe(true);

      // Student cannot enable classroom mode
      expect(classroom.enable('student-1')).toBe(false);

      // Teacher enables classroom mode
      expect(classroom.enable('teacher', 'src/Lesson1.vue', 1)).toBe(true);
      expect(classroom.isActive()).toBe(true);
      expect(classroom.canUserEditNow('teacher')).toBe(true);
      expect(classroom.canUserEditNow('student-1')).toBe(false);

      // Temporary speaker grant
      expect(classroom.grantTemporaryEdit('teacher', 'student-1')).toBe(true);
      expect(classroom.canUserEditNow('student-1')).toBe(true);

      expect(classroom.revokeTemporaryEdit('teacher', 'student-1')).toBe(true);
      expect(classroom.canUserEditNow('student-1')).toBe(false);

      expect(classroom.disable('teacher')).toBe(true);
      expect(classroom.canUserEditNow('student-1')).toBe(true);

      classroom.destroy();
      perms.destroy();
    });
  });

  describe('F159, F160, F161, F166, F171 — Comments, Chat, Activity Log & Toasts', () => {
    it('F159 & F160: manages inline comments anchored to file+line with reply threads and resolved status', () => {
      const docA = new Y.Doc();
      const docB = new Y.Doc();
      const storeA = new InlineCommentStore(docA);
      const storeB = new InlineCommentStore(docB);

      const thread = storeA.addComment({
        filePath: 'src/App.vue',
        line: 14,
        authorId: 'u1',
        authorName: 'Alice',
        body: 'Should we use computed() here?',
      });

      storeA.addReply(thread.id, {
        authorId: 'u2',
        authorName: 'Bob',
        body: 'Good catch, updating now.',
      });

      syncDocs(docA, docB);

      const synced = storeB.getCommentsByLine('src/App.vue', 14);
      expect(synced).toHaveLength(1);
      expect(synced[0]?.replies).toHaveLength(1);
      expect(synced[0]?.resolved).toBe(false);

      storeB.resolveComment(thread.id, 'u2');
      syncDocs(docA, docB);
      expect(storeA.getOpenComments()).toHaveLength(0);
      expect(storeA.getComment(thread.id)?.resolved).toBe(true);

      storeA.reopenComment(thread.id);
      expect(storeA.getOpenComments()).toHaveLength(1);

      storeA.destroy();
      storeB.destroy();
    });

    it('F161: parses @mentions and clickable file:line references in RoomChatStore', () => {
      expect(parseMentions('Hey @alice and @bob_dev, check test@example.com')).toEqual([
        'alice',
        'bob_dev',
      ]);

      const refs = parseFileLineReferences('Look at src/App.vue:42 and utils/math.ts:10-20 please');
      expect(refs).toHaveLength(2);
      expect(refs[0]).toMatchObject({ filePath: 'src/App.vue', line: 42 });
      expect(refs[1]).toMatchObject({ filePath: 'utils/math.ts', line: 10, endLine: 20 });

      const doc = new Y.Doc();
      const chat = new RoomChatStore(doc);
      const msg = chat.sendMessage({
        authorId: 'u1',
        authorName: 'Alice',
        text: 'Hi @bob check src/Counter.vue:18',
      });

      expect(msg.mentions).toEqual(['bob']);
      expect(msg.fileReferences[0]?.filePath).toBe('src/Counter.vue');
      expect(msg.fileReferences[0]?.line).toBe(18);
      expect(chat.getMessagesMentioning('bob')).toHaveLength(1);

      chat.destroy();
    });

    it('F166: records room activity history by file and user', () => {
      const doc = new Y.Doc();
      const log = new ActivityLogStore(doc, { maxEntries: 10 });

      log.record({
        action: 'file-edit',
        userId: 'u1',
        userName: 'Alice',
        filePath: 'src/App.vue',
        details: 'Updated template',
      });
      log.record({
        action: 'file-create',
        userId: 'u2',
        userName: 'Bob',
        filePath: 'src/New.vue',
      });

      expect(log.getActivities()).toHaveLength(2);
      expect(log.getActivitiesByFile('src/App.vue')).toHaveLength(1);
      expect(log.getActivitiesByUser('u2')).toHaveLength(1);

      log.destroy();
    });

    it('F171: generates toast notifications for user join, leave, and @mentions', () => {
      const toasts: CollabToast[] = [];
      const notifier = new CollabNotificationGenerator({
        localUserId: 'u1',
        localUserName: 'Alice',
      });
      notifier.onToast((t) => toasts.push(t));

      // Baseline seed emits no toasts
      expect(notifier.processParticipants([{ userId: 'u1', userName: 'Alice' }])).toHaveLength(0);

      // Bob joins
      notifier.processParticipants([
        { userId: 'u1', userName: 'Alice' },
        { userId: 'u2', userName: 'Bob', userColor: '#4ECDC4' },
      ]);
      expect(toasts[0]?.type).toBe('user-joined');
      expect(toasts[0]?.message).toContain('Bob');

      // Bob mentions @Alice in chat
      const doc = new Y.Doc();
      const chat = new RoomChatStore(doc);
      const msg = chat.sendMessage({
        authorId: 'u2',
        authorName: 'Bob',
        text: 'Hey @Alice look at src/App.vue:9',
      });
      const mentionToast = notifier.processChatMessage(msg);
      expect(mentionToast?.type).toBe('mention');
      expect(mentionToast?.filePath).toBe('src/App.vue');
      expect(mentionToast?.line).toBe(9);

      // Bob leaves
      notifier.processParticipants([{ userId: 'u1', userName: 'Alice' }]);
      expect(toasts[toasts.length - 1]?.type).toBe('user-left');

      chat.destroy();
    });
  });

  describe('F162, F163, F164, F165, F175 — Connection, Backoff, Preview Sync, Diagnostics & Latency', () => {
    it('F162: buffers operations while offline/reconnecting and flushes on online transition', async () => {
      const sent: string[] = [];
      const machine = new ConnectionStateMachine<string>({
        initialState: 'offline',
        onFlushOperation: (op) => {
          sent.push(`${op.type}:${op.payload}`);
        },
      });

      const r1 = await machine.dispatchOrQueue('edit', 'patch-1');
      const r2 = await machine.dispatchOrQueue('edit', 'patch-2');
      expect(r1.sentImmediately).toBe(false);
      expect(r2.sentImmediately).toBe(false);
      expect(machine.offlineQueue.size()).toBe(2);

      machine.transition('reconnecting', 'network-detected');
      expect(machine.getState()).toBe('reconnecting');
      expect(sent).toHaveLength(0);

      machine.transition('online', 'ws-open');
      await machine.flushQueue();
      expect(sent).toEqual(['edit:patch-1', 'edit:patch-2']);
      expect(machine.offlineQueue.size()).toBe(0);
    });

    it('F163: ExponentialBackoffReconnector doubles delays up to maxDelayMs and resets on success', async () => {
      const scheduled: Array<{ cb: () => void; delay: number }> = [];
      const reconnector = new ExponentialBackoffReconnector({
        baseDelayMs: 100,
        maxDelayMs: 500,
        multiplier: 2,
        jitterRatio: 0,
        maxAttempts: 5,
        scheduleFn: (cb, delay) => {
          scheduled.push({ cb, delay });
          return scheduled.length;
        },
        clearScheduleFn: vi.fn(),
      });

      expect(reconnector.computeDelay(0)).toBe(100);
      expect(reconnector.computeDelay(1)).toBe(200);
      expect(reconnector.computeDelay(2)).toBe(400);
      expect(reconnector.computeDelay(3)).toBe(500); // capped

      let calls = 0;
      const firstDelay = reconnector.schedule(async () => {
        calls++;
        return calls >= 2; // fail first, succeed second
      });
      expect(firstDelay).toBe(100);
      expect(scheduled).toHaveLength(1);

      // Run attempt 1 (fails -> schedules attempt 2 at 200ms)
      await scheduled[0]!.cb();
      expect(scheduled).toHaveLength(2);
      expect(scheduled[1]!.delay).toBe(200);

      // Run attempt 2 (succeeds -> resets attempt counter)
      await scheduled[1]!.cb();
      expect(reconnector.getAttempt()).toBe(0);
    });

    it('F164: PreviewRouteSync syncs active preview route when enabled', () => {
      const docA = new Y.Doc();
      const docB = new Y.Doc();
      const syncA = new PreviewRouteSync(docA, { enabled: true });
      const syncB = new PreviewRouteSync(docB, { enabled: true });

      const routesB: string[] = [];
      syncB.onRouteChange((r) => routesB.push(r.path));

      syncA.setRoute('/users/42', 'alice', { query: { tab: 'profile' } });
      syncDocs(docA, docB);

      expect(routesB).toEqual(['/users/42']);
      expect(syncB.getRoute()?.query?.tab).toBe('profile');

      // Disabled ignores updates
      syncA.setEnabled(false);
      expect(syncA.setRoute('/ignored', 'alice')).toBeNull();

      syncA.destroy();
      syncB.destroy();
    });

    it('F165: SharedDiagnosticsStore shares test results and console logs across peers', () => {
      const docA = new Y.Doc();
      const docB = new Y.Doc();
      const diagA = new SharedDiagnosticsStore(docA);
      const diagB = new SharedDiagnosticsStore(docB);

      diagA.publishTestResult({
        userId: 'u1',
        userName: 'Alice',
        passed: 5,
        failed: 1,
        skipped: 0,
        durationMs: 120,
        cases: [{ name: 'renders button', status: 'passed', durationMs: 12 }],
      });

      diagA.appendConsoleLog({
        userId: 'u1',
        userName: 'Alice',
        level: 'error',
        message: 'TypeError: cannot read properties of undefined',
      });

      syncDocs(docA, docB);

      expect(diagB.getLatestTestResult()?.failed).toBe(1);
      expect(diagB.getConsoleLogs('error')).toHaveLength(1);

      diagA.destroy();
      diagB.destroy();
    });

    it('F175: LatencyMonitor measures RTT, rolling average, min/max, jitter, and quality', () => {
      const monitor = new LatencyMonitor(10);
      expect(monitor.getStats().quality).toBe('unknown');

      const p1 = monitor.createPing(1000);
      expect(monitor.handlePong(p1.pingId, 1020)).toBe(20);

      const p2 = monitor.createPing(2000);
      expect(monitor.handlePong(p2.pingId, 2040)).toBe(40);

      const p3 = monitor.createPing(3000);
      expect(monitor.handlePong(p3.pingId, 3030)).toBe(30);

      const stats = monitor.getStats();
      expect(stats.lastRttMs).toBe(30);
      expect(stats.avgRttMs).toBe(30);
      expect(stats.minRttMs).toBe(20);
      expect(stats.maxRttMs).toBe(40);
      // |40-20| = 20, |30-40| = 10 -> avg jitter = 15
      expect(stats.jitterMs).toBe(15);
      expect(stats.quality).toBe('excellent');
    });
  });
});
