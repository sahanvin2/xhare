import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "../common/decorators";
import { HealthService } from "./health.service";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Public()
  @Get()
  liveness() {
    return this.health.liveness();
  }

  @Public()
  @Get("ready")
  readiness() {
    return this.health.readiness();
  }
}