"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedNorthstarCourier = seedNorthstarCourier;
const client_1 = require("@prisma/client");
const SEED_IDS = {
    vehicleVan01: '10000000-0000-4000-8000-000000000101',
    vehicleMoto02: '10000000-0000-4000-8000-000000000102',
    eventNs1001Created: '20000000-0000-4000-8000-000000001001',
    eventNs1002Assigned: '20000000-0000-4000-8000-000000001002',
    eventNs1003EnRoute: '20000000-0000-4000-8000-000000001003',
};
async function seedNorthstarCourier(prisma) {
    const organization = await prisma.organization.upsert({
        where: { slug: 'northstar-courier' },
        update: {
            name: 'Northstar Courier',
            defaultTimezone: 'Africa/Cairo',
            locationRetentionDays: 30,
        },
        create: {
            name: 'Northstar Courier',
            slug: 'northstar-courier',
            defaultTimezone: 'Africa/Cairo',
            locationRetentionDays: 30,
        },
    });
    const userSpecs = [
        {
            email: 'dispatcher@northstar.demo',
            displayName: 'Nadia Hassan',
            role: client_1.UserRole.dispatcher,
            preferredLocale: client_1.Locale.en,
        },
        {
            email: 'manager@northstar.demo',
            displayName: 'Tariq El-Masry',
            role: client_1.UserRole.operations_manager,
            preferredLocale: client_1.Locale.en,
        },
        {
            email: 'driver1@northstar.demo',
            displayName: 'Karim Mansour',
            role: client_1.UserRole.driver,
            preferredLocale: client_1.Locale.ar,
        },
        {
            email: 'driver2@northstar.demo',
            displayName: 'Omar Farouk',
            role: client_1.UserRole.driver,
            preferredLocale: client_1.Locale.en,
        },
    ];
    const usersByEmail = new Map();
    for (const spec of userSpecs) {
        const user = await prisma.user.upsert({
            where: { email: spec.email },
            update: {
                displayName: spec.displayName,
                preferredLocale: spec.preferredLocale,
            },
            create: {
                email: spec.email,
                displayName: spec.displayName,
                passwordHash: null,
                preferredLocale: spec.preferredLocale,
            },
        });
        usersByEmail.set(spec.email, user);
        await prisma.membership.upsert({
            where: {
                organizationId_userId: {
                    organizationId: organization.id,
                    userId: user.id,
                },
            },
            update: {
                role: spec.role,
            },
            create: {
                organizationId: organization.id,
                userId: user.id,
                role: spec.role,
            },
        });
    }
    const dispatcherUser = usersByEmail.get('dispatcher@northstar.demo');
    const driver1User = usersByEmail.get('driver1@northstar.demo');
    const driver2User = usersByEmail.get('driver2@northstar.demo');
    const van01 = await prisma.vehicle.upsert({
        where: {
            organizationId_id: {
                organizationId: organization.id,
                id: SEED_IDS.vehicleVan01,
            },
        },
        update: {
            label: 'Northstar Van 01',
            type: client_1.VehicleType.van,
            plateNumber: 'CAI-4821',
        },
        create: {
            id: SEED_IDS.vehicleVan01,
            organizationId: organization.id,
            label: 'Northstar Van 01',
            type: client_1.VehicleType.van,
            plateNumber: 'CAI-4821',
        },
    });
    const moto02 = await prisma.vehicle.upsert({
        where: {
            organizationId_id: {
                organizationId: organization.id,
                id: SEED_IDS.vehicleMoto02,
            },
        },
        update: {
            label: 'Northstar Moto 02',
            type: client_1.VehicleType.motorcycle,
            plateNumber: 'CAI-9104',
        },
        create: {
            id: SEED_IDS.vehicleMoto02,
            organizationId: organization.id,
            label: 'Northstar Moto 02',
            type: client_1.VehicleType.motorcycle,
            plateNumber: 'CAI-9104',
        },
    });
    const driver1Profile = await prisma.driverProfile.upsert({
        where: {
            organizationId_userId: {
                organizationId: organization.id,
                userId: driver1User.id,
            },
        },
        update: {
            vehicleId: van01.id,
        },
        create: {
            organizationId: organization.id,
            userId: driver1User.id,
            vehicleId: van01.id,
            activeStatus: client_1.DriverActiveStatus.on_shift,
        },
    });
    const driver2Profile = await prisma.driverProfile.upsert({
        where: {
            organizationId_userId: {
                organizationId: organization.id,
                userId: driver2User.id,
            },
        },
        update: {
            vehicleId: moto02.id,
        },
        create: {
            organizationId: organization.id,
            userId: driver2User.id,
            vehicleId: moto02.id,
            activeStatus: client_1.DriverActiveStatus.available,
        },
    });
    const deliverySpecs = [
        {
            referenceCode: 'NS-1001',
            recipientLabel: 'Maadi Pharmacy',
            destinationAddress: 'Road 9, Maadi, Cairo',
            destinationLat: 29.9602,
            destinationLng: 31.2569,
            priority: client_1.DeliveryPriority.normal,
            status: client_1.DeliveryStatus.queued,
            assignedDriverId: null,
            eventIdempotencyKey: SEED_IDS.eventNs1001Created,
            eventType: 'delivery.created',
            eventFromStatus: null,
            eventSource: client_1.DeliveryEventSource.dispatcher,
            eventActorUserId: dispatcherUser.id,
        },
        {
            referenceCode: 'NS-1002',
            recipientLabel: 'Zamalek Bookshop',
            destinationAddress: '26th of July Corridor, Zamalek, Cairo',
            destinationLat: 30.0609,
            destinationLng: 31.2197,
            priority: client_1.DeliveryPriority.high,
            status: client_1.DeliveryStatus.assigned,
            assignedDriverId: driver2Profile.id,
            eventIdempotencyKey: SEED_IDS.eventNs1002Assigned,
            eventType: 'delivery.assigned',
            eventFromStatus: client_1.DeliveryStatus.queued,
            eventSource: client_1.DeliveryEventSource.dispatcher,
            eventActorUserId: dispatcherUser.id,
        },
        {
            referenceCode: 'NS-1003',
            recipientLabel: 'Nasr City Medical Lab',
            destinationAddress: 'Abbas El Akkad St, Nasr City, Cairo',
            destinationLat: 30.0561,
            destinationLng: 31.3301,
            priority: client_1.DeliveryPriority.urgent,
            status: client_1.DeliveryStatus.en_route,
            assignedDriverId: driver1Profile.id,
            eventIdempotencyKey: SEED_IDS.eventNs1003EnRoute,
            eventType: 'delivery.en_route',
            eventFromStatus: client_1.DeliveryStatus.accepted,
            eventSource: client_1.DeliveryEventSource.driver,
            eventActorUserId: driver1User.id,
        },
    ];
    for (const spec of deliverySpecs) {
        const delivery = await prisma.delivery.upsert({
            where: {
                organizationId_referenceCode: {
                    organizationId: organization.id,
                    referenceCode: spec.referenceCode,
                },
            },
            update: {},
            create: {
                organizationId: organization.id,
                referenceCode: spec.referenceCode,
                recipientLabel: spec.recipientLabel,
                destinationAddress: spec.destinationAddress,
                destinationLat: spec.destinationLat,
                destinationLng: spec.destinationLng,
                priority: spec.priority,
                status: spec.status,
                assignedDriverId: spec.assignedDriverId,
                createdByUserId: dispatcherUser.id,
            },
        });
        await prisma.deliveryStop.upsert({
            where: {
                organizationId_deliveryId_sequence: {
                    organizationId: organization.id,
                    deliveryId: delivery.id,
                    sequence: 1,
                },
            },
            update: {},
            create: {
                organizationId: organization.id,
                deliveryId: delivery.id,
                sequence: 1,
                stopType: client_1.StopType.dropoff,
                address: spec.destinationAddress,
                lat: spec.destinationLat,
                lng: spec.destinationLng,
                status: client_1.StopStatus.pending,
            },
        });
        await prisma.deliveryEvent.upsert({
            where: {
                organizationId_actorKey_idempotencyKey: {
                    organizationId: organization.id,
                    actorKey: spec.eventActorUserId,
                    idempotencyKey: spec.eventIdempotencyKey,
                },
            },
            update: {},
            create: {
                organizationId: organization.id,
                deliveryId: delivery.id,
                actorUserId: spec.eventActorUserId,
                actorKey: spec.eventActorUserId,
                eventType: spec.eventType,
                fromStatus: spec.eventFromStatus,
                toStatus: spec.status,
                source: spec.eventSource,
                idempotencyKey: spec.eventIdempotencyKey,
            },
        });
    }
    return {
        organizationId: organization.id,
        deliveriesCount: deliverySpecs.length,
    };
}
async function main() {
    const prisma = new client_1.PrismaClient();
    try {
        const result = await seedNorthstarCourier(prisma);
        console.log(`Seeded Northstar Courier (org=${result.organizationId}, deliveries=${result.deliveriesCount}).`);
    }
    finally {
        await prisma.$disconnect();
    }
}
if (require.main === module) {
    main().catch((error) => {
        console.error('Failed to seed DispatchX database:', error);
        process.exitCode = 1;
    });
}
//# sourceMappingURL=seed.js.map