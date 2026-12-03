// Tipos comunes del asistente.
export type Ui =
  | { type: 'products'; items: ProductCardData[] }
  | { type: 'table'; title: string; columns: string[]; rows: string[][]; links?: string[] }
  | { type: 'link'; label: string; href: string };

export interface ProductCardData { id: string; name: string; slug: string; href: string; price: string; regular?: string; image: string | null; available: boolean }

export interface ToolOut { data: Record<string, unknown>; ui?: Ui | null }
export interface ToolDef {
  name: string;
  description: string;
  parameters: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
  run(args: Record<string, any>): Promise<ToolOut>;
}

export type Msg =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; rawParts?: unknown[] | null }
  | { role: 'tool'; results: Array<{ name: string; response: unknown }> };

export type ModelReply =
  | { disabled: true }
  | { error: true; status?: number; detail?: string }
  | { text: string; calls: Array<{ name: string; args: Record<string, any> }>; rawParts?: unknown[] | null; usage: { in: number; out: number } };

export type CallModel = (input: { system: string; messages: Msg[]; tools: ToolDef[] }) => Promise<ModelReply>;
