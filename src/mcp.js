import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { checkCueManifest, cueDrafts, InputError } from './service.js';

const metadata = { name: 'cuecraft', version: '0.1.0' };
const server = new McpServer(metadata);

function mcpResult(result) {
  return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
}

server.registerTool('cue_drafts', {
  description: 'Classify one licensed game effect with local CLAP and suggest editable, unconfirmed cues.',
  inputSchema: z.object({
    audio_base64: z.string().describe('Standard padded base64 of a WAV or Ogg Vorbis file.'),
    sound_file: z.string().describe('Game-relative asset path.'),
    candidates: z.array(z.object({
      category: z.string(),
      prompts: z.array(z.string()).length(3),
      caption_short: z.string().optional(),
      caption_long: z.string().optional(),
      icon: z.string().optional(),
      duration_seconds: z.number().optional(),
    })).min(3).max(32),
    license_confirmed: z.literal(true).describe('Permitted game effect with no voice or everyday recording.'),
    min_confidence: z.number().min(0).max(1).optional(),
    metal_click_margin: z.number().min(0).max(1).optional(),
  }),
}, async input => {
  try {
    return mcpResult(await cueDrafts(input));
  } catch (error) {
    if (!(error instanceof InputError)) console.error(error);
    const message = error instanceof InputError ? error.message : 'Local CLAP inference failed. See the server log.';
    return { isError: true, content: [{ type: 'text', text: message }] };
  }
});

server.registerTool('cue_manifest_validate', {
  description: 'Check shape, author confirmation and assignments against the game event list.',
  inputSchema: z.object({
    manifest: z.json(),
    required_event_ids: z.array(z.string()),
  }),
}, input => mcpResult(checkCueManifest(input)));

await server.connect(new StdioServerTransport());
