import { Global, Module } from "@nestjs/common";
import { ContentClassificationService } from "./content-classification.service";
import { ContentEligibilityService } from "./content-eligibility.service";
import { DiscoveryController } from "./discovery.controller";
import { DiscoveryEngineService } from "./discovery-engine.service";
import { DiscoverySchemaService } from "./discovery-schema.service";
import { EventIngestionService } from "./event-ingestion.service";
import { TaxonomyService } from "./taxonomy.service";
import { UserInterestService } from "./user-interest.service";

@Global()
@Module({
  controllers: [DiscoveryController],
  providers: [
    DiscoverySchemaService,
    TaxonomyService,
    ContentClassificationService,
    ContentEligibilityService,
    UserInterestService,
    EventIngestionService,
    DiscoveryEngineService,
  ],
  exports: [
    DiscoverySchemaService,
    TaxonomyService,
    ContentClassificationService,
    ContentEligibilityService,
    UserInterestService,
    EventIngestionService,
    DiscoveryEngineService,
  ],
})
export class DiscoveryModule {}
