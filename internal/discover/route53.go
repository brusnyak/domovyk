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
	"strings"

	"github.com/aws/aws-sdk-go-v2/service/route53"

	"github.com/brusnyak/domovyk/internal/inventory"
)

func scanRoute53Zones(ctx context.Context, c Route53API, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	input := &route53.ListHostedZonesInput{}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	for {
		page, err := c.ListHostedZones(svcCtx, input)
		if err != nil {
			cov.FirstError = fmt.Sprintf("list route53 hosted zones: %v", err)
			inv.Manifest.Services[KeyRoute53HostedZone] = cov
			return
		}
		for _, z := range page.HostedZones {
			private := "false"
			if z.Config != nil && z.Config.PrivateZone {
				private = "true"
			}
			id := strings.TrimPrefix(strVal(z.Id), "/hostedzone/")
			inv.Resources = append(inv.Resources, inventory.Resource{
				ID:      id,
				Service: "route53",
				Type:    "hosted-zone",
				Region:  region,
				State:   "active",
				Details: map[string]string{
					"name":         strVal(z.Name),
					"private_zone": private,
					"record_count": fmt.Sprintf("%d", int64Val(z.ResourceRecordSetCount)),
				},
			})
			cov.ResourceCount++
		}
		if !page.IsTruncated || page.NextMarker == nil || *page.NextMarker == "" {
			cov.PaginationComplete = true
			break
		}
		input.Marker = page.NextMarker
	}
	cov.Completed = true
	inv.Manifest.Services[KeyRoute53HostedZone] = cov
}
