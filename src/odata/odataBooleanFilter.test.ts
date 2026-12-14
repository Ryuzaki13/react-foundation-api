// @vitest-environment jsdom

import { compileFiltersToExpression, type FilterExpression } from "@ryuzaki13/react-foundation-lib/odata-service";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { odataQueryFn } from "./odataFetchFn";

const metadata = `<edmx:Edmx xmlns:edmx="http://schemas.microsoft.com/ado/2007/06/edmx">
	<edmx:DataServices>
		<Schema Namespace="DEMO" xmlns="http://schemas.microsoft.com/ado/2008/09/edm">
			<EntityType Name="Row">
				<Key><PropertyRef Name="ID" /></Key>
				<Property Name="ID" Type="Edm.String" Nullable="false" />
				<Property Name="FOR_ME" Type="Edm.Boolean" />
				<Property Name="ON_SIGN" Type="Edm.Boolean" />
				<Property Name="FLAG" Type="Edm.String" MaxLength="1" />
			</EntityType>
			<EntityContainer Name="Demo">
				<EntitySet Name="Rows" EntityType="DEMO.Row" />
			</EntityContainer>
		</Schema>
	</edmx:DataServices>
</edmx:Edmx>`;

/** Проверяем итоговый URL после разбора EDMX и сериализации выражения настоящим транспортом. */
async function requestFilter(expression: FilterExpression<Record<string, unknown>> | undefined) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const requests: URL[] = [];

	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const url = new URL(input instanceof Request ? input.url : String(input), "https://example.test");

		requests.push(url);

		if (url.pathname.endsWith("/$metadata")) return new Response(metadata, { headers: { "Content-Type": "application/xml" } });

		return Response.json({ d: { results: [] } });
	});

	try {
		await odataQueryFn<Record<string, unknown>>({
			odata: { service: "DEMO", target: "Rows" },
			options: { expression }
		})({ client });

		expect(requests).toHaveLength(2);

		return requests[1].searchParams.get("$filter");
	} finally {
		client.clear();
	}
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("логические значения в $filter", () => {
	it("использует Edm.Boolean для двух включённых флажков без явного типа условия", async () => {
		const expression = compileFiltersToExpression(
			["FOR_ME", "ON_SIGN"].map((id) => ({
				id,
				kind: "local",
				componentId: "checkbox",
				controlType: "boolean",
				ownerColumnId: id,
				columnIds: [id],
				binding: {
					kind: "boolean",
					trueFilter: { conditions: [{ columnId: id, operation: "eq", valueSource: "input" }] }
				}
			})),
			{ FOR_ME: true, ON_SIGN: true }
		);
		const original = structuredClone(expression);

		expect(await requestFilter(expression)).toBe("(FOR_ME eq true and ON_SIGN eq true)");
		expect(expression).toEqual(original);
	});

	it("различает false, строковый флаг ABAP и поле без метаданных в одной группе", async () => {
		const filter = await requestFilter({
			conditions: [
				{ key: "FOR_ME", operation: "ne", value: false },
				{ key: "FLAG", value: true },
				{ key: "UNKNOWN", value: false }
			]
		});

		expect(filter).toBe("(FOR_ME ne false or FLAG eq 'X' or UNKNOWN eq ' ')");
	});

	it("сохраняет проверку явно заданного типа при конфликте с метаданными", async () => {
		await expect(requestFilter({ conditions: [{ key: "FOR_ME", type: "string", value: true }] })).rejects.toThrow(
			"Некорректное значение для типа 'string'"
		);
	});
});
