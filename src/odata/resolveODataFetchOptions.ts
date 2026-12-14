import {
	type EntityColumnProperty,
	type FilterCondition,
	type FilterExpression,
	type ODataOperationMethod,
	type ODataTargetMetadata
} from "@ryuzaki13/react-foundation-lib/odata-service";

import { type ODataFetchOptions } from "./odataFetch";
import { ODATA_OPERATION_QUERY } from "./odataOperationConstants";
import { type BaseURLType } from "./transport";

/**
 * Один флажок может фильтровать и Edm.Boolean, и строковый флаг ABAP.
 * Уточняем тип по колонке каждого условия. Выражение может использоваться
 * повторно для другой сущности, поэтому копируем только изменённые ветви.
 */
function resolveBooleanFilterTypes<T>(expression: FilterExpression<T>, columns: readonly EntityColumnProperty[]): FilterExpression<T> {
	if (expression.conditions) {
		let conditions: FilterCondition<T>[] | undefined;

		for (const [index, condition] of expression.conditions.entries()) {
			if (condition.type !== undefined || typeof condition.value !== "boolean") continue;
			if (!columns.some((column) => column.id === condition.key && column.type === "boolean")) continue;

			conditions ??= expression.conditions.slice();
			conditions[index] = { ...condition, type: "boolean" };
		}

		return conditions ? { ...expression, conditions } : expression;
	}

	let filters: FilterExpression<T>[] | undefined;

	for (const [index, filter] of expression.filters.entries()) {
		const resolved = resolveBooleanFilterTypes(filter, columns);
		if (resolved === filter) continue;

		filters ??= expression.filters.slice();
		filters[index] = resolved;
	}

	return filters ? { ...expression, filters } : expression;
}

/** Реальный запрос и его DEV-предпросмотр должны формировать одинаковый $filter. */
export function resolveODataFetchOptions<T>(
	method: ODataOperationMethod,
	target: ODataTargetMetadata,
	options: ODataFetchOptions<T>,
	baseUrl: BaseURLType,
	swCache?: string
): ODataFetchOptions<T> {
	const resolved = swCache ? { ...options, baseUrl, swCache } : { ...options, baseUrl };

	if (method === ODATA_OPERATION_QUERY && resolved.expression && "columns" in target && target.columns.length) {
		resolved.expression = resolveBooleanFilterTypes(resolved.expression, target.columns);
	}

	return resolved;
}
