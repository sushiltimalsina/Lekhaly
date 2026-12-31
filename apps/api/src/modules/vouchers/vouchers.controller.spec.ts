import { INestApplication, NotFoundException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import request from "supertest";
import { VouchersController } from "./vouchers.controller";
import { VouchersService } from "./vouchers.service";

describe("VouchersController", () => {
  let app: INestApplication;
  const vouchers = {
    getById: jest.fn(),
    listPartyAdvanceApplications: jest.fn()
  };

  beforeEach(async () => {
    vouchers.getById.mockRejectedValue(new NotFoundException("Voucher not found"));
    vouchers.listPartyAdvanceApplications.mockResolvedValue([]);
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [VouchersController],
      providers: [{ provide: VouchersService, useValue: vouchers }]
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    jest.clearAllMocks();
  });

  it("routes an empty advance application history to the history endpoint, not voucher lookup", async () => {
    const partyId = "00000000-0000-4000-8000-000000000001";

    await request(app.getHttpServer())
      .get("/vouchers/advance-applications")
      .query({ partyId })
      .expect(200)
      .expect([]);

    expect(vouchers.listPartyAdvanceApplications).toHaveBeenCalledWith(undefined, partyId, undefined);
    expect(vouchers.getById).not.toHaveBeenCalled();
  });
});
