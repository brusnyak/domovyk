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

	elbv2 "github.com/aws/aws-sdk-go-v2/service/elasticloadbalancingv2"

	"github.com/brusnyak/domovyk/internal/inventory"
)

func scanELBv2LoadBalancers(ctx context.Context, c ELBv2API, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	input := &elbv2.DescribeLoadBalancersInput{}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	for {
		page, err := c.DescribeLoadBalancers(svcCtx, input)
		if err != nil {
			cov.FirstError = fmt.Sprintf("describe load balancers: %v", err)
			inv.Manifest.Services[KeyELBv2LoadBalancer] = cov
			return
		}
		for _, lb := range page.LoadBalancers {
			state := ""
			if lb.State != nil {
				state = string(lb.State.Code)
			}
			inv.Resources = append(inv.Resources, inventory.Resource{
				ID:      strVal(lb.LoadBalancerName),
				Service: "elbv2",
				Type:    "load-balancer",
				Region:  region,
				State:   state,
				Tags:    map[string]string{},
				Arn:     strVal(lb.LoadBalancerArn),
				Details: map[string]string{
					"lb_type":  string(lb.Type),
					"scheme":   string(lb.Scheme),
					"dns_name": strVal(lb.DNSName),
					"vpc_id":   strVal(lb.VpcId),
				},
			})
			cov.ResourceCount++
		}
		if page.NextMarker == nil || *page.NextMarker == "" {
			cov.PaginationComplete = true
			break
		}
		input.Marker = page.NextMarker
	}
	cov.Completed = true
	inv.Manifest.Services[KeyELBv2LoadBalancer] = cov
}
