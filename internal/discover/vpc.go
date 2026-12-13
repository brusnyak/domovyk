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

	"github.com/aws/aws-sdk-go-v2/service/ec2"
	ec2types "github.com/aws/aws-sdk-go-v2/service/ec2/types"

	"github.com/brusnyak/domovyk/internal/inventory"
)

func ec2Tags(in []ec2types.Tag) map[string]string {
	tags := map[string]string{}
	for _, t := range in {
		if t.Key == nil || t.Value == nil {
			continue
		}
		tags[*t.Key] = *t.Value
	}
	return tags
}

func scanVPCSubnets(ctx context.Context, c EC2API, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	input := &ec2.DescribeSubnetsInput{}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	for {
		page, err := c.DescribeSubnets(svcCtx, input)
		if err != nil {
			cov.FirstError = fmt.Sprintf("describe vpc subnets: %v", err)
			inv.Manifest.Services[KeyVPCSubnet] = cov
			return
		}
		for _, s := range page.Subnets {
			inv.Resources = append(inv.Resources, inventory.Resource{
				ID:      strVal(s.SubnetId),
				Service: "vpc",
				Type:    "subnet",
				Region:  region,
				State:   string(s.State),
				Tags:    ec2Tags(s.Tags),
				Arn:     strVal(s.SubnetArn),
				Details: map[string]string{
					"vpc_id":            strVal(s.VpcId),
					"cidr_block":        strVal(s.CidrBlock),
					"availability_zone": strVal(s.AvailabilityZone),
					"map_public_ip":     boolVal(s.MapPublicIpOnLaunch),
				},
			})
			cov.ResourceCount++
		}
		if page.NextToken == nil || *page.NextToken == "" {
			cov.PaginationComplete = true
			break
		}
		input.NextToken = page.NextToken
	}
	cov.Completed = true
	inv.Manifest.Services[KeyVPCSubnet] = cov
}

func scanVPCSecurityGroups(ctx context.Context, c EC2API, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	input := &ec2.DescribeSecurityGroupsInput{}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	for {
		page, err := c.DescribeSecurityGroups(svcCtx, input)
		if err != nil {
			cov.FirstError = fmt.Sprintf("describe security groups: %v", err)
			inv.Manifest.Services[KeyVPCSecurityGroup] = cov
			return
		}
		for _, g := range page.SecurityGroups {
			inv.Resources = append(inv.Resources, inventory.Resource{
				ID:      strVal(g.GroupId),
				Service: "vpc",
				Type:    "security-group",
				Region:  region,
				State:   "active",
				Tags:    ec2Tags(g.Tags),
				Arn:     strVal(g.SecurityGroupArn),
				Details: map[string]string{
					"name":          strVal(g.GroupName),
					"vpc_id":        strVal(g.VpcId),
					"ingress_rules": fmt.Sprintf("%d", len(g.IpPermissions)),
					"egress_rules":  fmt.Sprintf("%d", len(g.IpPermissionsEgress)),
				},
			})
			cov.ResourceCount++
		}
		if page.NextToken == nil || *page.NextToken == "" {
			cov.PaginationComplete = true
			break
		}
		input.NextToken = page.NextToken
	}
	cov.Completed = true
	inv.Manifest.Services[KeyVPCSecurityGroup] = cov
}
