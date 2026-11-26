import { Body, Controller, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { Public } from "../common/decorators/public.decorator";
import { TranslateService } from "./translate.service";

const translateSchema = z.object({
  q: z.union([z.string().max(4000), z.array(z.string().max(1500)).max(80)]),
  target: z.string().min(2).max(12),
  source: z.string().min(2).max(12).optional(),
});

@ApiTags("translate")
@Controller("translate")
export class TranslateController {
  constructor(private readonly translate: TranslateService) {}

  @Public()
  @Post()
  @ApiOperation({ summary: "Translate text or subtitle cue arrays via LibreTranslate / fallback engine." })
  translateText(@Body() raw: unknown) {
    const input = translateSchema.parse(raw);
    return this.translate.translateBatch(input.q, input.target, input.source ?? "auto");
  }
}
