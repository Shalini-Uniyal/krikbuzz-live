import { ballDto } from './dto';

/** Row shape of a persisted ball (also the input to the WS ball message). */
export interface BallRow {
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  runs: number;
  extras: number;
  wicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary: string | null;
}

/** Build the WebSocket `ball` message. `seq` is the increasing integer the contract requires. */
export function ballMessage(b: BallRow): Record<string, unknown> {
  return { type: 'ball', ...ballDto(b), ts: new Date().toISOString() };
}
