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

	"github.com/aws/aws-sdk-go-v2/service/cloudfront"

	"github.com/brusnyak/domovyk/internal/inventory"
)

func scanCloudFrontDistributions(ctx context.Context, c CloudFrontAPI, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	input := &cloudfront.ListDistributionsInput{}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	for {
		page, err := c.ListDistributions(svcCtx, input)
		if err != nil {
			cov.FirstError = fmt.Sprintf("list cloudfront distributions: %v", err)
			inv.Manifest.Services[KeyCloudFrontDistribution] = cov
			return
		}
		list := page.DistributionList
		if list == nil {
			cov.PaginationComplete = true
			break
		}
		for _, d := range list.Items {
			aliases := 0
			if d.Aliases != nil {
				aliases = len(d.Aliases.Items)
			}
			enabled := ""
			if d.Enabled != nil {
				enabled = fmt.Sprintf("%t", *d.Enabled)
			}
			inv.Resources = append(inv.Resources, inventory.Resource{
				ID:      strVal(d.Id),
				Service: "cloudfront",
				Type:    "distribution",
				Region:  "global",
				State:   strVal(d.Status),
				Arn:     strVal(d.ARN),
				Details: map[string]string{
					"domain_name": strVal(d.DomainName),
					"enabled":     enabled,
					"aliases":     fmt.Sprintf("%d", aliases),
					"price_class": string(d.PriceClass),
				},
			})
			cov.ResourceCount++
		}
		if !boolTrue(list.IsTruncated) || list.NextMarker == nil || *list.NextMarker == "" {
			cov.PaginationComplete = true
			break
		}
		input.Marker = list.NextMarker
	}
	cov.Completed = true
	inv.Manifest.Services[KeyCloudFrontDistribution] = cov
}
