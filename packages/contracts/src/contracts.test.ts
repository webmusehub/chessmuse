import { describe, expect, it } from 'vitest';
import {
  GameDrawClaimSchema,
  MoveIntentSchema,
  QueueJoinSchema,
  TIME_CONTROL_PRESETS,
} from './index.js';

describe('@chessmuse/contracts', () => {
  it('defines canonical MVP time control presets in integer milliseconds', () => {
    expect(TIME_CONTROL_PRESETS.bullet_1_0.baseMs).toBe(60_000);
    expect(TIME_CONTROL_PRESETS.blitz_3_2.baseMs).toBe(180_000);
    expect(TIME_CONTROL_PRESETS.blitz_3_2.incrementMs).toBe(2_000);
    expect(TIME_CONTROL_PRESETS.rapid_10_0.baseMs).toBe(600_000);
    expect(TIME_CONTROL_PRESETS.rapid_10_0.publicQueueEnabledByDefault).toBe(true);
  });

  it('accepts valid strict move intent and rejects unknown trusted fields', () => {
    const valid = MoveIntentSchema.safeParse({
      gameId: '11111111-1111-4111-8111-111111111111',
      commandId: '22222222-2222-4222-8222-222222222222',
      expectedVersion: 0,
      from: 'e2',
      to: 'e4',
      promotion: null,
    });
    expect(valid.success).toBe(true);

    const forged = MoveIntentSchema.safeParse({
      gameId: '11111111-1111-4111-8111-111111111111',
      commandId: '22222222-2222-4222-8222-222222222222',
      expectedVersion: 0,
      from: 'e2',
      to: 'e4',
      fen: 'tampered',
    });
    expect(forged.success).toBe(false);
  });

  it('validates queue join and draw claim schemas strictly', () => {
    expect(QueueJoinSchema.safeParse({ presetId: 'rapid_10_0', rated: false }).success).toBe(true);
    expect(QueueJoinSchema.safeParse({ presetId: 'invalid', rated: false }).success).toBe(false);
    expect(
      GameDrawClaimSchema.safeParse({
        gameId: '11111111-1111-4111-8111-111111111111',
        commandId: '22222222-2222-4222-8222-222222222222',
        expectedVersion: 4,
        intendedMove: { from: 'g1', to: 'f3' },
      }).success,
    ).toBe(true);
  });
});
