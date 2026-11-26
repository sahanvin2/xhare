import { Global, Module } from "@nestjs/common";
import { AbilityFactory } from "./ability.factory";

/** Exposes the RBAC ability factory to guards and feature modules globally. */
@Global()
@Module({
  providers: [AbilityFactory],
  exports: [AbilityFactory],
})
export class PolicyModule {}