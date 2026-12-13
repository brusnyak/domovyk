/*
 * Copyright 2026 Yegor
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package discover

import (
	"context"
	"fmt"

	"github.com/aws/aws-sdk-go-v2/service/dynamodb"

	"github.com/brusnyak/domovyk/internal/inventory"
)

func scanDynamoDBTables(ctx context.Context, c DynamoDBAPI, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	input := &dynamodb.ListTablesInput{}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	for {
		page, err := c.ListTables(svcCtx, input)
		if err != nil {
			cov.FirstError = fmt.Sprintf("list dynamodb tables: %v", err)
			inv.Manifest.Services[KeyDynamoDBTable] = cov
			return
		}
		for _, name := range page.TableNames {
			res := inventory.Resource{
				ID:      name,
				Service: "dynamodb",
				Type:    "table",
				Region:  region,
				State:   "active",
				Details: map[string]string{},
			}
			// Describe is best effort: a denied DescribeTable keeps the table listed.
			if d, derr := c.DescribeTable(svcCtx, &dynamodb.DescribeTableInput{TableName: &name}); derr == nil && d != nil && d.Table != nil {
				t := d.Table
				res.State = string(t.TableStatus)
				res.Arn = strVal(t.TableArn)
				res.Details["item_count"] = fmt.Sprintf("%d", int64Val(t.ItemCount))
				res.Details["size_bytes"] = fmt.Sprintf("%d", int64Val(t.TableSizeBytes))
				if t.BillingModeSummary != nil {
					res.Details["billing_mode"] = string(t.BillingModeSummary.BillingMode)
				}
				res.Details["global_secondary_indexes"] = fmt.Sprintf("%d", len(t.GlobalSecondaryIndexes))
				res.Details["stream_enabled"] = "false"
				if t.StreamSpecification != nil && t.StreamSpecification.StreamEnabled != nil && *t.StreamSpecification.StreamEnabled {
					res.Details["stream_enabled"] = "true"
				}
			}
			inv.Resources = append(inv.Resources, res)
			cov.ResourceCount++
		}
		if page.LastEvaluatedTableName == nil || *page.LastEvaluatedTableName == "" {
			cov.PaginationComplete = true
			break
		}
		input.ExclusiveStartTableName = page.LastEvaluatedTableName
	}
	cov.Completed = true
	inv.Manifest.Services[KeyDynamoDBTable] = cov
}
