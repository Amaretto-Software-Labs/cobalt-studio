// SPDX-License-Identifier: MIT
import { applySchema, inspectSchema, reviewSchema } from './film-schema.mjs';

export function registerFilmTools(server, request, asText) {
  server.registerTool('inspect_film',{
    description:'Inspect a presentation, its scenes, camera variants, source frames, titles, benchmark data, audio, clock and project revision. End frames are exclusive.',
    inputSchema:inspectSchema, annotations:{readOnlyHint:true},
  },async args=>asText(await request('inspect-film',args)));
  for (const verify of [false,true]) {
    server.registerTool(verify?'verify_film':'preview_film',{
      description:(verify ? 'Check all editable bounds and sample composited pixels around cuts and motion. ' : '') +
        'Render 1–16 zero-based film frames as a labeled contact sheet. Use edits to preview a candidate, compare to include the saved version first. Leaves the project unchanged.',
      inputSchema:reviewSchema, annotations:{readOnlyHint:true},
    },async args=>{
      const { before,frames,sheet,...result } = await request(verify?'verify-film':'review-film',args);
      const metadata = { ...result,frames:frames.map(({data,mimeType,...frame})=>frame) };
      const content = asText(metadata).content;
      const add = (text,data) => content.push({type:'text',text},{type:'image',mimeType:'image/jpeg',data});
      if (before) add('Saved film',before.sheet);
      add(result.candidate ? 'Proposed film' : 'Saved film',sheet);
      return {content};
    });
  }
  server.registerTool('apply_film_edits',{
    description:'Apply a reviewed batch to one presentation as one undoable edit. Use the revision from inspect_film. Refresh after conflicts. A camera edit prepares a playable draft before saving.',
    inputSchema:applySchema,annotations:{destructiveHint:false},
  },async args=>asText(await request('edit-film',args)));
}
