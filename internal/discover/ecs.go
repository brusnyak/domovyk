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

	"github.com/aws/aws-sdk-go-v2/service/ecs"

	"github.com/brusnyak/domovyk/internal/inventory"
)

// ecsClusterArns lists every cluster ARN, following NextToken.
func ecsClusterArns(ctx context.Context, c ECSAPI) ([]string, error) {
	var arns []string
	input := &ecs.ListClustersInput{}
	for {
		page, err := c.ListClusters(ctx, input)
		if err != nil {
			return nil, err
		}
		arns = append(arns, page.ClusterArns...)
		if page.NextToken == nil || *page.NextToken == "" {
			return arns, nil
		}
		input.NextToken = page.NextToken
	}
}

func scanECSClusters(ctx context.Context, c ECSAPI, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	arns, err := ecsClusterArns(svcCtx, c)
	if err != nil {
		cov.FirstError = fmt.Sprintf("list ecs clusters: %v", err)
		inv.Manifest.Services[KeyECSCluster] = cov
		return
	}
	for i := 0; i < len(arns); i += 100 {
		end := min(i+100, len(arns))
		out, err := c.DescribeClusters(svcCtx, &ecs.DescribeClustersInput{Clusters: arns[i:end]})
		if err != nil {
			cov.FirstError = fmt.Sprintf("describe ecs clusters: %v", err)
			inv.Manifest.Services[KeyECSCluster] = cov
			return
		}
		for _, cl := range out.Clusters {
			inv.Resources = append(inv.Resources, inventory.Resource{
				ID:      strVal(cl.ClusterName),
				Service: "ecs",
				Type:    "cluster",
				Region:  region,
				State:   strVal(cl.Status),
				Arn:     strVal(cl.ClusterArn),
				Details: map[string]string{
					"running_tasks":   fmt.Sprintf("%d", cl.RunningTasksCount),
					"active_services": fmt.Sprintf("%d", cl.ActiveServicesCount),
				},
			})
			cov.ResourceCount++
		}
	}
	cov.PaginationComplete = true
	cov.Completed = true
	inv.Manifest.Services[KeyECSCluster] = cov
}

func scanECSServices(ctx context.Context, c ECSAPI, region string, inv *inventory.Inventory) {
	cov := inventory.ServiceCoverage{Attempted: true}
	svcCtx, cancel := context.WithTimeout(ctx, defaultTimeout)
	defer cancel()

	clusters, err := ecsClusterArns(svcCtx, c)
	if err != nil {
		cov.FirstError = fmt.Sprintf("list ecs clusters: %v", err)
		inv.Manifest.Services[KeyECSService] = cov
		return
	}
	for _, cluster := range clusters {
		var svcArns []string
		input := &ecs.ListServicesInput{Cluster: &cluster}
		for {
			page, err := c.ListServices(svcCtx, input)
			if err != nil {
				cov.FirstError = fmt.Sprintf("list ecs services in %s: %v", cluster, err)
				inv.Manifest.Services[KeyECSService] = cov
				return
			}
			svcArns = append(svcArns, page.ServiceArns...)
			if page.NextToken == nil || *page.NextToken == "" {
				break
			}
			input.NextToken = page.NextToken
		}
		// DescribeServices accepts at most 10 services per call.
		for i := 0; i < len(svcArns); i += 10 {
			end := min(i+10, len(svcArns))
			out, err := c.DescribeServices(svcCtx, &ecs.DescribeServicesInput{Cluster: &cluster, Services: svcArns[i:end]})
			if err != nil {
				cov.FirstError = fmt.Sprintf("describe ecs services in %s: %v", cluster, err)
				inv.Manifest.Services[KeyECSService] = cov
				return
			}
			for _, s := range out.Services {
				inv.Resources = append(inv.Resources, inventory.Resource{
					ID:      strVal(s.ServiceName),
					Service: "ecs",
					Type:    "service",
					Region:  region,
					State:   strVal(s.Status),
					Arn:     strVal(s.ServiceArn),
					Details: map[string]string{
						"cluster_arn":     strVal(s.ClusterArn),
						"launch_type":     string(s.LaunchType),
						"desired_count":   fmt.Sprintf("%d", s.DesiredCount),
						"running_count":   fmt.Sprintf("%d", s.RunningCount),
						"task_definition": strVal(s.TaskDefinition),
					},
				})
				cov.ResourceCount++
			}
		}
	}
	cov.PaginationComplete = true
	cov.Completed = true
	inv.Manifest.Services[KeyECSService] = cov
}
